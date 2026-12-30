'use strict';
(async () => {
    const state = document.getElementById('state');
    const slug = location.pathname.slice(1).replace(/\/$/, '').toLowerCase();
    if (!slug) {
        state.textContent = 'บริการย่อลิงก์สำหรับสมาชิก CPDKK Smart Tools';
        return;
    }
    if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(slug)) {
        state.textContent = 'ชื่อลิงก์ไม่ถูกต้อง';
        return;
    }
    try {
        const response = await fetch('https://blrvpiyzdcghrkccrjqm.supabase.co/rest/v1/rpc/qr_short_resolve', {
            method:'POST',
            headers:{'Content-Type':'application/json', apikey:'sb_publishable_iHtBHISGGxxhlCDbsR7PpA_wbix-Bf5'},
            body:JSON.stringify({slug})
        });
        if (!response.ok) throw Error();
        const target = await response.json();
        if (!target) {
            state.textContent = 'ไม่พบลิงก์ หรือลิงก์ยังไม่เปิดใช้งาน ถูกพัก หรือหมดอายุแล้ว';
            return;
        }
        const url = new URL(target);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
            url.hostname === location.hostname ||
            (url.hostname === 'cpdkhonkaen.github.io' && /^\/QR-Code-CPDKK\/(s\/?|s\/index\.html|go\.html)$/.test(url.pathname))) throw Error();
        location.replace(url.href);
    } catch {
        state.textContent = 'เปิดลิงก์ไม่ได้ กรุณาลองใหม่หรือติดต่อผู้สร้างลิงก์';
    }
})();
