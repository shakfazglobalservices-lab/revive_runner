// Cloud profiles (Supabase). The game always saves on the device first; this copies it online.
// Only the publishable key belongs here. It is safe in public because of the row rules in supabase/schema.sql.
(() => {
  const URL_ = 'https://nkjtvkhbcgshvbeiotiq.supabase.co';
  const KEY = 'sb_publishable_fLjPOW81FIis_9BgLsa0Cw_-zcrlwdy';
  const FIELDS = ['name', 'wallet', 'total', 'owned', 'suit', 'helmet', 'trail', 'artifacts', 'stats', 'friends', 'layout', 'since'];
  const label = document.getElementById('cloud');
  const say = text => { label.textContent = text; };
  window.cloudSync = { ready: false, error: null };
  if (!window.supabase?.createClient) {
    window.cloudSync.error = 'Supabase client did not load';
    window.createProfileTransferCode = async () => { throw new Error(window.cloudSync.error); };
    window.claimProfileTransferCode = async () => { throw new Error(window.cloudSync.error); };
    return say('Saved on this device only · cloud client missing');
  }
  const db = window.supabase.createClient(URL_, KEY);
window.cloudDb = db;
  window.cloudDb = db; // live.js uses the same connection
  let uid = null, ready = false, busy = false, timer = 0, channel = null, catalogChannel = null;

  const read = key => { try { return +localStorage.getItem(key) || 0; } catch { return 0; } };
  // One short text per difficulty, "time,time,time,time" in distance order, so it fits the column's size limit
  const bests = () => Object.fromEntries(Object.keys(LEVELS)
    .map(l => [l, RACE_LENGTHS.map(len => { const t = read(bestKey(l, len)); return t ? +t.toFixed(1) : ''; }).join(',')])
    .filter(e => /\d/.test(e[1])));
  const fail = error => {
    console.warn('Cloud save:', error);
    window.cloudSync.ready = false; window.cloudSync.error = error?.message || error?.code || 'Cloud request failed';
    const why = error.code === 'anonymous_provider_disabled' ? 'guest sign-in is not switched on'
      : ['PGRST205', '42P01'].includes(error.code) ? 'the profiles table is not created yet'
      : 'cannot reach the server';
    say(`Saved on this device · cloud off: ${why}`);
  };
  const done = () => { window.cloudSync.ready = true; window.cloudSync.error = null; say(`Cloud save on · ID ${(window.playerCode || uid).slice(0, 8)}`); };

  // The newer copy wins; best times keep the faster of the two
  function merge(row, force = false) {
    if (!row) return;
    for (const [level, times] of Object.entries(row.best || {})) {
      if (!LEVELS[level] || typeof times !== 'string') continue; // older single times mixed all distances
      times.split(',').forEach((value, i) => {
        const len = RACE_LENGTHS[i], time = +value, mine = len && read(bestKey(level, len));
        if (len && time > 0 && (!mine || time < mine)) try { localStorage.setItem(bestKey(level, len), time); } catch {}
      });
    }
    if (!force && row.saved_at <= (profile.saved_at || 0)) return;
    for (const f of FIELDS) if (row[f] !== undefined && row[f] !== null) profile[f] = row[f];
    profile.artifacts = profile.artifacts && typeof profile.artifacts === 'object' ? profile.artifacts : {};
    profile.stats = profile.stats && typeof profile.stats === 'object' ? profile.stats : {};
    profile.friends = Array.isArray(profile.friends) ? profile.friends : [];
    profile.layout = profile.layout && typeof profile.layout === 'object' ? profile.layout : {};
    profile.equippedArtifacts = Array.isArray(row.equipped_artifacts) ? row.equipped_artifacts : [];
    profile.saved_at = row.saved_at;
    try { localStorage.setItem('ne-profile', JSON.stringify(profile)); } catch {}
    document.getElementById('name').value = profile.name;
    wear();
    if (state === 'shop') shop();
    if (state === 'profile' && typeof renderProfile === 'function') renderProfile();
    document.getElementById('rank').textContent = `${RANKS[rank()][1]} · ◆ ${profile.wallet}`;
  }

  function subscribe() {
    if (channel || !uid) return;
    channel = db.channel(`profile-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${uid}` }, payload => {
        if (payload.eventType === 'DELETE') return;
        merge(payload.new, true);
        say(`Cloud save on · live · ID ${uid.slice(0, 8)}`);
      })
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { channel = null; setTimeout(subscribe, 3000); }
      });
  }

  async function loadCatalog() {
    const { data, error } = await db.from('artifact_catalog').select('*').eq('active', true).order('sort_order', { ascending: true });
    if (!error && data?.length) window.setArtifactCatalog?.(data);
  }
  function subscribeCatalog() {
    if (catalogChannel) return;
    catalogChannel = db.channel('artifact-catalog')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'artifact_catalog' }, () => loadCatalog())
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { catalogChannel = null; setTimeout(subscribeCatalog, 3000); }
      });
  }

  async function push() {
    const row = { id: uid, player_code: window.playerCode || uid.replaceAll('-', '').slice(0, 8).toUpperCase(), best: bests(), saved_at: profile.saved_at || Date.now() };
    for (const f of FIELDS) row[f] = profile[f];
    row.equipped_artifacts = profile.equippedArtifacts || [];
    const { error } = await db.from('profiles').upsert(row);
    error ? fail(error) : done();
  }

  // Sign in as a guest (first visit only), fetch the online copy, then send ours
  async function connect() {
    if (busy) return;
    busy = true;
    say('Connecting…');
    try {
      let { data: { session } } = await db.auth.getSession();
      if (!session) {
        const { data, error } = await db.auth.signInAnonymously();
        if (error) throw error;
        session = data.session;
      }
      uid = session.user.id; window.playerId = uid; window.playerCode = uid.replaceAll('-', '').slice(0, 8).toUpperCase();
      await loadCatalog();
      subscribeCatalog();
      const { data: row, error } = await db.from('profiles').select('*').eq('id', uid).maybeSingle();
      if (error) throw error;
      if (row) { merge(row); window.playerCode = row.player_code || window.playerCode; if (state === 'profile' && typeof renderProfile === 'function') renderProfile(); }
      const { data: revived } = await db.from('revived_records').select('time,replay,race_length').eq('approved', true).order('time', { ascending: true }).limit(1).maybeSingle();
      window.setRevivedRecord?.(revived || null);
      ready = true;
      window.cloudSync.ready = true; window.cloudSync.error = null;
      subscribe();
      await push();
    } catch (error) { fail(error); }
    busy = false;
  }

  // Wait a moment after the last change, so typing a name sends one update
  window.onSave = () => {
    clearTimeout(timer);
    timer = setTimeout(() => ready ? push().catch(fail) : connect(), 1200);
  };
  window.reloadCloudProfile = async () => {
    if (!uid) return false;
    const { data, error } = await db.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (error) throw error;
    if (data) merge(data, true);
    return !!data;
  };
  window.createProfileTransferCode = async () => {
    if (!ready || !uid) throw new Error(window.cloudSync.error || 'Cloud profile is still connecting');
    const { data, error } = await db.rpc('create_profile_transfer_code');
    if (error) throw error;
    return Array.isArray(data) ? data[0]?.code : data?.code || data;
  };
  window.claimProfileTransferCode = async code => {
    if (!ready || !uid) throw new Error(window.cloudSync.error || 'Cloud profile is still connecting');
    const { data, error } = await db.rpc('claim_profile_transfer_code', { transfer_code: String(code || '').trim().toUpperCase() });
    if (error) throw error;
    await window.reloadCloudProfile();
    return data;
  };
  addEventListener('online', () => window.onSave());
  connect();
})();
