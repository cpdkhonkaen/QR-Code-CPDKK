'use strict';
(async () => {
    const state = document.getElementById('state');
    const slug = location.search.slice(1).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(slug)) {
        state.textContent = 'ชื่อลิงก์ไม่ถูกต้อง';
        return;
    }
    try {
        const target = await LogoLibrary.request('/rest/v1/rpc/qr_short_resolve',{method:'POST',body:{slug}});
        if (!target) {
            state.textContent = 'ไม่พบลิงก์ หรือลิงก์นี้ยังไม่เปิดใช้งาน ถูกพัก หรือหมดอายุแล้ว';
            return;
        }
        const url = new URL(target);
        const root = new URL('../', location.href).pathname;
        if (!['http:','https:'].includes(url.protocol) || url.username || url.password ||
            (url.origin === location.origin && ['s','s/','s/index.html','go.html'].some(p=>url.pathname===root+p))) throw Error();
        location.replace(url.href);
    } catch {
        state.textContent = 'เปิดลิงก์ไม่ได้ กรุณาลองอีกครั้งหรือติดต่อผู้สร้างลิงก์';
    }
})();
