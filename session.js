'use strict';
const QrSession = (() => {
    const key = 'cpdkk-qr-refresh';
    const {request} = LogoLibrary;
    let current, timer, version = 0;
    async function profile(token) {
        const rpc = name => request('/rest/v1/rpc/' + name,{token,method:'POST',body:{}});
        const id = await rpc('qr_enroll');
        const [row] = await request('/rest/v1/qr_members?select=id,display_name&id=eq.'+id+'&active=is.true',{token});
        return row && {...row,token,admin:await rpc('can_manage_qr_logos') === true};
    }
    function remember(refresh) {
        try {
            if (refresh) localStorage.setItem(key, refresh);
            else localStorage.removeItem(key);
        } catch {}
    }
    function start(account) {
        version++;
        clearTimeout(timer);
        current = account;
        remember(account?.remember ? account.refresh : null);
        if (account?.refresh) timer = setTimeout(restore, 45*60000);
        QrHistory.setUser(account);
        if (account?.admin) {
            document.getElementById('nav-settings').style.display = 'flex';
            document.getElementById('nav-stats').style.display = 'block';
            document.getElementById('work-group-section').style.display = 'grid';
            document.getElementById('btn-download-and-drive').classList.remove('hidden');
        }
    }
    async function restore() {
        const attempt = version;
        try {
            const refresh_token = current?.refresh || localStorage.getItem(key);
            if (!refresh_token) return;
            const session = await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token}});
            const account = await profile(session.access_token);
            if (attempt !== version) return;
            if (!account) return start(null);
            account.refresh = session.refresh_token;
            account.remember = current?.remember ?? true;
            if (current && current.id === account.id && current.admin === account.admin) {
                Object.assign(current,account);
                if (account.remember) remember(account.refresh);
                timer = setTimeout(restore,45*60000);
            } else start(account);
        } catch (e) {
            if (attempt === version && [400,401,403].includes(e.status)) start(null);
        }
    }
    async function logout() {
        const token = current?.token;
        start(null);
        if (token) await request('/auth/v1/logout?scope=local',{method:'POST',token}).catch(()=>{});
        location.reload();
    }
    return {profile,start,restore,logout,get account(){return current;}};
})();
