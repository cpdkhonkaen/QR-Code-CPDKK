'use strict';
const SmartTools = (() => {
    const el = id => document.getElementById(id);
    const grid = el('tools-grid'), nav = el('nav-home').parentElement, tabs = el('qr-tabs');
    const recent = el('tools-recent'), summary = el('tools-summary'), gate = el('member-gate').querySelector('iframe');
    const items = [
        ['create','สร้าง QR Code','สร้าง QR ทั่วไปหรือ Dynamic QR และดูประวัติของฉัน','<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h4v4h-3m-4-2v2m7-7h.01M6.5 6.5h.01m11 0h.01m-11 11h.01"/>'],
        ['scan','สแกน QR Code','เปิดกล้อง อัปโหลดรูป หรือวางภาพเพื่ออ่าน QR','<path d="M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3M3 12h18M8 8h3m2 8h3"/>'],
        ['short','ย่อลิงก์','ย่อลิงก์ยาวให้จำง่าย พร้อมดูจำนวนครั้งที่เปิด','<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>'],
        ['pages','Smart Link Page','รวมหลายลิงก์ไว้ในหน้าเดียว สแกน QR ครั้งเดียวก็เลือกเปิดได้','<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 8h18M7 12h10M7 16h6"/>'],
        ['dynamic','สร้าง Dynamic QR','เปลี่ยนลิงก์ปลายทางได้ภายหลัง โดยใช้ QR เดิม','<path d="M21 9a9 9 0 0 0-15-4L3 8m0-5v5h5M3 15a9 9 0 0 0 15 4l3-3m0 5v-5h-5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>'],
        ['mine','ประวัติของฉัน','ดู QR ที่บันทึกไว้ จัดโฟลเดอร์ ติดดาว และดาวน์โหลดซ้ำ','<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2"/>']
    ];
    const names = new Map(items.map(([id,title])=>[id,title]));
    const icon = content => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+content+'</svg>';
    const arrow = icon('<path d="M4 12h16m-6-6 6 6-6 6"/>');
    let account, pending, ready=false, statsVersion=0;
    const url = new URL(location.href);
    const initial = url.searchParams.get('view');
    if (names.has(initial) || initial==='login' || initial==='signup') {
        if (names.has(initial)) pending=initial;
        url.searchParams.delete('view');
        history.replaceState(null,'',url);
    }
    const qrViews = ['create','dynamic','mine'];
    for (const [id,title,text,art] of items) {
        if (qrViews.includes(id)) {
            const tab=document.createElement('button');
            tab.type='button';
            tab.dataset.tool=id;
            tab.setAttribute('aria-controls','section-'+id);
            tab.innerHTML=icon(art)+'<span>'+title+'</span>';
            tabs.append(tab);
            if (id!=='create') continue;
        }
        const card=document.createElement('button');
        card.type='button';
        card.dataset.tool=id;
        card.className='tool-card';
        const badge='<span class="tool-icon">'+icon(art)+'</span>';
        card.innerHTML='<span class="tool-top">'+badge+'</span><strong>'+title+'</strong><span class="tool-desc">'+text+'</span><span class="tool-go">เข้าใช้งาน '+arrow+'</span>';
        grid.append(card);
        const option=document.createElement('button');
        option.id='nav-'+id;
        option.dataset.tool=id;
        option.textContent=title;
        nav.append(option);
    }
    document.addEventListener('click',event=>{
        const button=event.target.closest('button[data-tool]');
        if (button) open(button.dataset.tool);
    });
    function login() {
        document.body.classList.add('locked');
        document.title='เข้าสู่ระบบ · CPDKK Smart Tools';
        if (!gate.hidden) return;
        gate.src='manage.html?v=26&panel=1&login=1'+(initial==='signup' && !ready ? '&signup=1' : '');
        gate.hidden=false;
    }
    window.addEventListener('message',event=>{
        if (event.origin!==location.origin || event.source!==gate.contentWindow || gate.hidden ||
            account || event.data?.type!=='member-session') return;
        const member=event.data.account;
        if (member?.id && member.token && member.refresh) QrSession.start(member);
    });
    function lastUsed(id) {
        recent.hidden=true;
        if (!account) return;
        try {
            const key='cpdkk.lastTool.'+account.id;
            if (names.has(id)) localStorage.setItem(key,id);
            const value=localStorage.getItem(key);
            if (!names.has(value)) return;
            recent.dataset.tool=value;
            recent.textContent='ใช้ล่าสุด · '+names.get(value)+' →';
            recent.hidden=false;
        } catch {}
    }
    function show(id) {
        if (!account?.token) return;
        const section=el('section-'+id);
        if (!section) return;
        if (id!=='scan') window.QRScanner?.reset();
        document.querySelectorAll('.tab-content').forEach(s=>s.classList.toggle('active',s===section));
        const inQR=qrViews.includes(id);
        tabs.hidden=!inQR;
        for (const group of [nav,tabs]) {
            const current=group===nav && inQR ? 'create' : id;
            for (const button of group.children) {
                if (button.dataset.tool===current) button.setAttribute('aria-current','page');
                else button.removeAttribute('aria-current');
            }
        }
        document.title=(names.has(id)?names.get(id)+' · ':'')+'CPDKK Smart Tools';
        lastUsed(id);
        window.scrollTo(0,0);
        if (id==='home' && account?.admin) loadStats(account);
    }
    function open(id) {
        if (id!=='home' && !names.has(id)) return;
        pending=null;
        if (!account?.token) {
            pending=id;
            if (ready) login();
            return;
        }
        show(id);
        if (id==='dynamic') DynamicQR.edit();
        if (id==='short') DynamicQR.load(true);
        if (id==='pages') SmartPages.list();
        if (id==='mine') QrHistory.load();
    }
    function setUser(user) {
        const previous=account;
        account=user;
        document.body.classList.toggle('tools-member',!!user);
        summary.hidden=true;
        statsVersion++;
        el('tools-numbers').replaceChildren();
        lastUsed();
        if (!user) {
            window.QRScanner?.reset();
            document.body.classList.add('locked');
            if (previous) {
                // Drop unsaved form data, dialogs and images before another member signs in.
                location.reload();
            } else if (ready) login();
            return;
        }
        gate.hidden=true;
        gate.removeAttribute('src');
        document.body.classList.remove('locked');
        if (!previous) {
            loadPresetLogos();
            QRExport.update();
        }
        open(pending || 'home');
    }
    async function start() {
        await QrSession.restore();
        if (!account) login();
        ready=true;
    }
    async function loadStats(user) {
        if (!user?.admin) return;
        const version=++statsVersion;
        const rpc=(name,body={})=>LogoLibrary.request('/rest/v1/rpc/'+name,{token:user.token,method:'POST',body});
        const list=el('tools-numbers');
        summary.hidden=false;
        list.textContent='กำลังโหลดสถิติ…';
        try {
            const [usage,stats,report]=await Promise.all([
                rpc('qr_admin_usage'),rpc('qr_tools',{op:'dashboard'}),rpc('qr_export_report',{yr:0,mo:0,skip_rows:0})
            ]);
            if (version!==statsVersion || account!==user) return;
            const opens=Object.values(stats.daily).reduce((total,n)=>total+Number(n),0);
            list.replaceChildren();
            for (const [label,count] of [['สมาชิก',usage.members],['ดาวน์โหลด QR สะสม',Number(report.members)+Number(report.guests)],['ลิงก์สั้น',stats.short],['ยอดเปิดลิงก์สะสม',opens]]) {
                const metric=document.createElement('div'),title=document.createElement('dt'),value=document.createElement('dd');
                title.textContent=label;
                value.textContent=Number(count).toLocaleString('th-TH');
                metric.append(title,value);
                list.append(metric);
            }
        } catch {
            if (version!==statsVersion || account!==user) return;
            const retry=document.createElement('button');
            retry.textContent='โหลดสถิติไม่ได้ · ลองอีกครั้ง';
            retry.onclick=()=>loadStats(user);
            list.replaceChildren(retry);
        }
    }
    return {open,show,start,setUser};
})();
