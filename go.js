'use strict';
(async () => {
    const state = document.getElementById('state');
    const link = location.hash.slice(1);
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(link)) {
        state.textContent = 'ลิงก์ QR ไม่ถูกต้อง';
        return;
    }
    try {
        const target = await LogoLibrary.request('/rest/v1/rpc/qr_resolve',{method:'POST',body:{link}});
        if (!target) {
            state.textContent = 'ไม่พบ QR นี้ หรือลิงก์ยังไม่เปิดใช้งาน ถูกพัก หรือหมดอายุแล้ว';
            return;
        }
        if (LinkPage.is(target)) {
            const page = LinkPage.decode(target);
            document.title = page.title + ' · Smart Link Page';
            document.body.className = 'lp-public';
            document.body.replaceChildren(LinkPage.render(page));
            return;
        }
        const url = new URL(target);
        if (!['http:','https:'].includes(url.protocol) || url.username || url.password ||
            (url.origin === location.origin && url.pathname === location.pathname)) throw Error();
        location.replace(url.href);
    } catch {
        state.textContent = 'เปิดปลายทางไม่ได้ กรุณาลองสแกนใหม่หรือติดต่อผู้สร้าง QR';
    }
})();
