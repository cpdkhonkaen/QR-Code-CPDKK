'use strict';

const Members = (() => {
    const api = '/rest/v1/qr_members?select=id,display_name,active,created_at,deleted_at,email,job_title,work_group&auth_id=not.is.null';
    const trash = el('member-trash');
    const dialog = el('member-editor'), input = el('member-value');
    const list = el('member-list'), search = el('member-search'), filter = el('member-filter');
    let rows = [];

    function tab(page) {
        el('admin-password').reset();
        for (const button of el('admin-tabs').querySelectorAll('button[aria-controls]')) {
            const selected = button.id === page + '-tab';
            el(button.getAttribute('aria-controls')).hidden = !selected;
            button.setAttribute('aria-pressed', String(selected));
        }
    }

    const number = value => value.toLocaleString('th-TH',{maximumFractionDigits:2});
    const mb = bytes => bytes > 0 && bytes < 10000 ? '< 0.01 MB' : number(bytes/1e6) + ' MB';
    function meter(id, bytes, limit, label) {
        const percent = bytes / limit * 100;
        const bar = el(id + '-bar');
        bar.value = Math.min(100,percent);
        bar.closest('article').classList.toggle('warn',percent >= 80);
        el(id + '-used').textContent = mb(bytes) + ' / ' + label;
        el(id + '-pct').textContent = (percent > 0 && percent < 0.01 ? '< 0.01' : number(percent)) + '%';
    }
    const cleanYear = el('clean-year'), cleanMonth = el('clean-month');
    const cleanDialog = el('clean-dialog'), summary = el('clean-summary');
    const today = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'numeric'}).formatToParts(new Date());
    const part = key => Number(today.find(p=>p.type===key).value);
    for (let year=part('year');year>=2026;year--) cleanYear.add(new Option(year+543,year));
    for (let month=1;month<=12;month++) {
        const label = new Date(2026,month-1,1).toLocaleString('th-TH',{month:'long'});
        cleanMonth.add(new Option(label,month));
    }
    cleanMonth.add(new Option('ทั้งปี',0));
    cleanMonth.value = String(part('month'));
    const yearFilter = el('exports-year'), monthFilter = el('exports-month');
    const exportRows = el('exports-list');
    const kinds = {url:'เว็บไซต์',text:'ข้อความ',wifi:'Wi-Fi',phone:'เบอร์โทร',email:'อีเมล',promptpay:'พร้อมเพย์'};
    for (const option of cleanYear.options) yearFilter.add(option.cloneNode(true));
    for (const option of cleanMonth.options) if (+option.value) monthFilter.add(option.cloneNode(true));
    let offset = 0;
    function report(skip = 0) {
        tab('exports');
        monthFilter.disabled = yearFilter.value === '0';
        if (monthFilter.disabled) monthFilter.value = '0';
        el('exports-result').hidden = true;
        el('exports-status').textContent = 'กำลังโหลดสถิติ…';
        run(async () => {
            try {
                const stats = await request('/rest/v1/rpc/qr_export_report',{
                    method:'POST',token,body:{yr:+yearFilter.value,mo:+monthFilter.value,skip_rows:skip}
                });
                offset = skip;
                const total = stats.members + stats.guests;
                const dated = total - stats.prior;
                el('exports-total').textContent = number(total);
                el('exports-members').textContent = number(stats.members);
                el('exports-guests').textContent = number(stats.guests);
                el('exports-prior').textContent = stats.prior ?
                    'ยอดรวมมีประวัติสมาชิกเดิมที่ลบไปแล้ว ' + stats.prior + ' รายการที่ไม่ทราบวันที่ จึงไม่แสดงในตารางและยอดรายเดือนหรือรายปี' : '';
                exportRows.replaceChildren();
                for (const event of stats.records) {
                    const tr = exportRows.insertRow();
                    tr.insertCell().textContent = new Date(event.created_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'});
                    tr.insertCell().textContent = event.signed_in ? 'สมาชิก' : 'ผู้ใช้ทั่วไป';
                    tr.insertCell().textContent = kinds[event.kind] || event.kind;
                    tr.insertCell().textContent = event.format.toUpperCase();
                }
                const end = skip + stats.records.length;
                el('exports-range').textContent = stats.records.length ?
                    number(skip+1)+'–'+number(end)+' จาก '+number(dated) : 'ไม่มีรายการในช่วงนี้';
                el('exports-prev').disabled = skip === 0;
                el('exports-next').disabled = end >= dated;
                el('exports-result').hidden = false;
                el('exports-status').textContent = '';
                notify('');
            } catch (err) {
                el('exports-status').textContent = 'โหลดสถิติไม่ได้ กรุณาลองอีกครั้ง';
                throw err;
            }
        });
    }
    yearFilter.onchange = monthFilter.onchange = el('exports-tab').onclick =
        el('exports-refresh').onclick = () => report();
    el('exports-prev').onclick = () => report(Math.max(0,offset-20));
    el('exports-next').onclick = () => report(offset+20);
    let preview;
    function resetPreview() {
        preview = null;
        el('clean-open').hidden = true;
        summary.textContent = '';
        cleanDialog.close();
    }
    cleanYear.onchange = cleanMonth.onchange = resetPreview;
    const cleanup = body => request('/rest/v1/rpc/qr_history_cleanup',{token,method:'POST',body});
    el('clean-preview').onclick = () => run(async () => {
        resetPreview();
        const period = {yr:Number(cleanYear.value),mo:Number(cleanMonth.value)};
        const label = cleanMonth.selectedOptions[0].text + ' ' + cleanYear.selectedOptions[0].text;
        const report = await cleanup({...period,preview_key:null});
        summary.textContent = label + ' • ลบได้ ' + number(report.eligible) +
            ' รายการ • เก็บรายการติดดาว ' + number(report.protected) + ' รายการ';
        if (report.eligible > 0) {
            preview = {...period,preview_key:report.preview_key};
            el('clean-open').hidden = false;
        }
        notify('');
    });
    el('clean-open').onclick = () => {
        if (!preview) return;
        el('clean-description').textContent = 'ประวัติ QR ของทุกบัญชี • ' + summary.textContent;
        cleanDialog.showModal();
    };
    el('clean-cancel').onclick = () => cleanDialog.close();
    el('clean-confirm').onclick = async () => {
        if (!preview || pending) return;
        const body = preview;
        resetPreview();
        let done;
        await run(async () => {
            try {
                done = await cleanup(body);
            } catch (error) {
                if (error.status === 409) fail('รายการเปลี่ยนไป ยังไม่ได้ลบ กรุณาตรวจจำนวนใหม่');
                throw error;
            }
        });
        if (done) {
            usage();
            summary.textContent = 'ล้างแล้ว ' + number(done.removed) + ' รายการ • เก็บรายการติดดาว ' +
                number(done.protected) + ' รายการ';
        }
    };

    let daily={};
    function chart() {
        const period=el('dash-period').value;
        const today=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Bangkok'}));
        const y=today.getFullYear(), m=today.getMonth(), d=today.getDate();
        const n=period==='day'?30:period==='month'?12:Math.max(1,y-2026+1);
        const keys=new Map();
        for (let i=n-1;i>=0;i--) {
            const date=new Date(Date.UTC(y,m-(period==='month'?i:0),period==='day'?d-i:1));
            const key=period==='year'?String(y-i):date.toISOString().slice(0,period==='day'?10:7);
            keys.set(key,0);
        }
        for (const [day,value] of Object.entries(daily)) {
            const key=day.slice(0,period==='day'?10:period==='month'?7:4);
            if (keys.has(key)) keys.set(key,keys.get(key)+Number(value));
        }
        const root=el('dash-chart'),max=Math.max(1,...keys.values());
        root.replaceChildren();
        let total=0;
        for (const [key,value] of keys) {
            const [year,month,day]=key.split('-');
            const col=document.createElement('div'),wrap=document.createElement('span'),bar=document.createElement('progress');
            const label=day?day+'/'+month:month?month+'/'+String(+year+543).slice(-2):String(+year+543);
            total+=value;
            bar.max=max;bar.value=value;bar.setAttribute('aria-label',key+' '+number(value)+' ครั้ง');
            wrap.append(bar);col.append(number(value),wrap,label);root.append(col);
        }
        root.scrollLeft=root.scrollWidth;
        el('dash-total').textContent='รวมในช่วงนี้ '+number(total)+' ครั้ง';
    }
    function dashboard() {
        tab('dashboard');
        const message=el('dash-message'),cards=el('dash-cards'),top=el('dash-top');
        message.textContent='กำลังโหลดภาพรวม…';
        run(async()=>{
            const rpc=(name,body={})=>request('/rest/v1/rpc/'+name,{method:'POST',token,body});
            try {
                const [usage,stats,report]=await Promise.all([rpc('qr_admin_usage'),rpc('qr_tools',{op:'dashboard'}),rpc('qr_export_report',{yr:0,mo:0,skip_rows:0})]);
                daily=stats.daily;
                const scans=Object.values(daily).reduce((n,v)=>n+Number(v),0);
                cards.replaceChildren();top.replaceChildren();
                function card(label,value,limit) {
                    const box=document.createElement('div'),metric=document.createElement('strong');
                    metric.textContent=limit ? mb(value)+' · '+Math.round(100*value/limit)+'%' : number(value);
                    if (limit && value>=limit*.8) box.className='warn';
                    box.append(label,metric);cards.append(box);
                }
                card('บัญชีสมาชิก',usage.members);
                card('ดาวน์โหลด QR สะสม',report.members+report.guests);
                card('สมาชิกดาวน์โหลด',report.members);card('ผู้เยี่ยมชมดาวน์โหลด',report.guests);
                card('ลิงก์สั้น',stats.short);card('Dynamic QR',stats.dynamic);
                card('ยอดเปิดลิงก์สะสม',scans);
                card('ฐานข้อมูล / 500 MB',usage.database,500e6);card('Storage / 1 GB',usage.storage,1e9);
                message.textContent=cards.querySelector('.warn')?'พื้นที่ใช้งานถึง 80% แล้ว • ตรวจรายละเอียดในเมนูการใช้งาน Supabase':'อัปเดต '+new Date(usage.as_of).toLocaleString('th-TH');
                for (const r of stats.top) {
                    const item=document.createElement('li'),count=document.createElement('b');
                    count.textContent=number(r.scans)+' ครั้ง';
                    item.append(count,r.title+(r.slug?' · cpdkk.pages.dev/'+r.slug:' · Dynamic QR'));top.append(item);
                }
                if (!stats.top.length) top.textContent='ยังไม่มีลิงก์';
                chart();notify('');
            } catch (error) { message.textContent='โหลดภาพรวมไม่ได้ กรุณาลองใหม่';throw error; }
        });
    }
    el('dashboard-tab').onclick=el('dashboard-refresh').onclick=dashboard;
    el('dash-period').onchange=chart;
    function usage() {
        resetPreview();
        tab('usage');
        el('usage-data').hidden = true;
        el('usage-status').textContent = 'กำลังอ่านข้อมูล…';
        run(async () => {
            try {
                const report = await request('/rest/v1/rpc/qr_admin_usage',{method:'POST',token,body:{}});
                meter('db',report.database,500e6,'500 MB');
                meter('files',report.storage,1e9,'1 GB');
                const available = 500e6 - report.database;
                el('db-free').textContent = (available >= 0 ? 'เหลือ ' : 'เกินโควตา ') + mb(Math.abs(available));
                el('used-history').textContent = number(report.history_count) + ' รายการ · ' + mb(report.history);
                el('used-logos').textContent = number(report.logo_count) + ' ไฟล์ · ' + mb(report.logos);
                el('used-dynamic').textContent = number(report.dynamic_count) + ' รายการ';
                el('used-members').textContent = number(report.members) + ' บัญชี';
                el('usage-status').textContent = 'อัปเดต ' + new Date(report.as_of).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}) + ' น. (เวลาไทย)';
                el('usage-data').hidden = false;
                notify('');
            } catch (error) {
                el('usage-status').textContent = 'โหลดข้อมูลไม่ได้ กรุณากดโหลดใหม่';
                throw error;
            }
        });
    }

    function show(action, row) {
        const name = row?.display_name;
        const edit = action === 'แก้ชื่อ';
        el('member-heading').textContent = action;
        el('member-help').textContent = edit ? 'ระบุชื่อผู้ใช้ไม่เกิน 80 ตัวอักษร' :
            name + ' • ประวัติเดิมจะยังอยู่';
        input.value = edit ? name || '' : '';
        input.readOnly = false;
        input.hidden = !edit;
        el('member-close').textContent = 'ยกเลิก';
        const ok = el('member-ok');
        ok.textContent = edit ? 'บันทึก' : 'ยืนยัน';
        ok.onclick = () => {
            if (edit && !input.value.trim()) return input.focus();
            const body = edit ? {display_name:input.value.trim()} :
                {active:!row.active};
            dialog.close();
            return run(() => save(row,body));
        };
        dialog.showModal();
        if (edit) input.focus();
    }

    async function save(row, body) {
        const [saved] = await request(api + '&id=eq.' + row.id + '&deleted_at=is.null', {
            token, body, method:'PATCH', headers:{Prefer:'return=representation'}
        });
        if (!saved) fail('ไม่พบผู้ใช้ กรุณาโหลดใหม่');
        Object.assign(row, saved);
        search.value = filter.value = '';
        draw();
        notify('บันทึกแล้ว');
    }

    function confirmTrash(row) {
        const restore = !!row.deleted_at;
        el('trash-heading').textContent = restore ? 'กู้คืนผู้ใช้นี้หรือไม่?' : 'ลบบัญชีนี้ถาวรหรือไม่?';
        el('trash-name').textContent = row.display_name + ' · ' + row.email;
        el('trash-info').textContent = restore
            ? 'บัญชีจะกลับมาในสถานะระงับ พร้อมประวัติ QR เดิม กดเปิดใช้งานเมื่อต้องการให้เข้าใช้ได้อีกครั้ง'
            : 'ลบแล้วกู้บัญชีไม่ได้ ลิงก์ Dynamic QR เดิมจะหยุดทำงาน ประวัติเดิมยังเก็บแยกไว้ในระบบ สมัครใหม่ด้วยอีเมลเดิมได้โดยเริ่มจากประวัติว่าง';
        const confirm = el('trash-confirm');
        confirm.textContent = restore ? 'กู้คืน' : 'ลบบัญชีถาวร';
        confirm.className = restore ? 'primary' : 'danger';
        confirm.onclick = () => {
            trash.close();
            return run(async () => {
                if (!restore) {
                    let removed;
                    try {
                        removed = await request('/rest/v1/rpc/qr_delete_account', {
                            token, method:'POST', body:{member:row.id, expected_email:row.email}
                        });
                    } catch (error) {
                        if (error.status === 401) throw error;
                        fail('ยืนยันผลลบไม่ได้ กรุณาโหลดรายชื่อใหม่และตรวจอีเมลบัญชี');
                    }
                    if (removed !== true) fail('ลบบัญชีไม่สำเร็จ กรุณาโหลดใหม่');
                    rows = rows.filter(item => item.id !== row.id);
                    draw();
                    notify('ลบบัญชีแล้ว สมัครใหม่ด้วยอีเมลเดิมได้');
                    return;
                }
                const condition = 'eq.' + encodeURIComponent(row.deleted_at);
                const [saved] = await request(api + '&id=eq.' + row.id + '&deleted_at=' + condition, {
                    token, method:'PATCH', headers:{Prefer:'return=representation'},
                    body:{active:false, deleted_at:null}
                });
                if (!saved) fail('ข้อมูลผู้ใช้เปลี่ยนไป กรุณาโหลดรายการใหม่');
                Object.assign(row, saved);
                filter.value = 'inactive';
                draw();
                notify('กู้คืนแล้ว บัญชียังระงับอยู่');
            });
        };
        trash.showModal();
    }

    el('trash-cancel').onclick = () => trash.close();
    trash.onclose = () => {
        el('trash-name').textContent = '';
        el('trash-confirm').onclick = null;
    };

    const pw = el('member-password'), pwForm = el('mp-form');
    let target, saving = false;
    function openPassword(row) {
        if (saving || !row.active || row.deleted_at || row.id === managerId || !row.email) return;
        target = {member:row.id,email:row.email};
        el('mp-target').textContent = row.display_name + '\n' + row.email;
        el('mp-status').textContent = '';
        el('mp-hint').hidden = el('mp-send').hidden = el('mp-change').hidden = false;
        pwForm.hidden = true;
        pwForm.reset();
        pw.showModal();
    }
    pw.oncancel = event => { if (saving) event.preventDefault(); };
    pw.onclose = () => {
        pwForm.reset();
        target = null;
        el('mp-target').textContent = el('mp-status').textContent = '';
    };
    el('mp-close').onclick = () => pw.close();
    el('mp-change').onclick = () => {
        el('mp-hint').hidden = el('mp-send').hidden = el('mp-change').hidden = true;
        pwForm.hidden = false;
        el('mp-new').focus();
    };
    el('mp-send').onclick = () => updatePassword('send');
    pwForm.onsubmit = event => { event.preventDefault(); updatePassword('reset'); };
    async function updatePassword(action) {
        if (saving || !target || !token) return;
        const status = el('mp-status'), reset = action === 'reset';
        const body = {...target,action};
        if (reset) {
            body.password = el('mp-new').value;
            if (body.password.trim().length < 8) return status.textContent = 'กรุณาใช้รหัสผ่านอย่างน้อย 8 ตัวอักษร';
            if (body.password !== el('mp-again').value) return status.textContent = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน';
        }
        if (!confirm((reset ? 'ยืนยันการเปลี่ยนรหัสผ่านของ ' : 'ยืนยันการส่งลิงก์รีเซ็ตไปที่ ') + target.email + '?')) return;
        saving = true;
        pwForm.reset();
        for (const item of pw.querySelectorAll('button,input')) item.disabled = true;
        status.textContent = 'กำลังดำเนินการ…';
        try {
            const result = await request('/functions/v1/qr-member-password',{method:'POST',token,body});
            if (!result?.ok) throw new Error();
            pw.close();
            notify(reset ? 'เปลี่ยนรหัสผ่านสมาชิกแล้ว' : 'ส่งคำขอรีเซ็ตแล้ว ให้สมาชิกตรวจอีเมลและจดหมายขยะ');
        } catch (error) {
            status.textContent = ({
                401:'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',403:'เฉพาะผู้ดูแลสำนักงานเท่านั้น',
                409:'ข้อมูลบัญชีไม่ตรงหรือบัญชีนี้ไม่รองรับ กรุณาโหลดรายชื่อใหม่',
                422:'รหัสผ่านไม่ผ่านเงื่อนไข กรุณาลองรหัสใหม่',429:'ทำรายการบ่อยเกินไป กรุณารอสักครู่'
            })[error.status] || 'ไม่สามารถยืนยันผลได้ กรุณาตรวจสอบก่อนลองใหม่';
        } finally {
            delete body.password;
            for (const item of pw.querySelectorAll('button,input')) item.disabled = false;
            saving = false;
        }
    }
    function draw() {
        list.replaceChildren();
        const deleted = filter.value === 'trash';
        const group = rows.filter(r => !!r.deleted_at === deleted);
        const visible = group.filter(r => [r.display_name,r.email,r.job_title,r.work_group].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
            && (deleted || !filter.value || r.active === (filter.value === 'active')));
        el('member-count').textContent = (deleted ? 'ถังขยะ • ' : '') + 'แสดง ' + visible.length + ' จาก ' + group.length + ' บัญชี';
        for (const row of visible) {
            const item = document.createElement('div');
            item.className = 'member-row';
            item.innerHTML = '<div class="identity"><strong></strong><small></small></div><span></span><div class="actions-row"></div>';
            item.querySelector('strong').textContent = row.display_name;
            item.querySelector('small').textContent = (deleted ? 'ลบเมื่อ ' : 'เพิ่มเมื่อ ') +
                new Date(row.deleted_at || row.created_at).toLocaleDateString('th-TH');
            if (row.email) item.querySelector('small').textContent = [row.job_title,row.work_group,row.email,item.querySelector('small').textContent].filter(Boolean).join(' · ');
            const status = item.querySelector('span');
            status.className = row.active ? 'status' : 'status inactive';
            status.textContent = deleted ? 'ลบแล้ว' : row.active ? 'เปิดใช้งาน' : 'ระงับแล้ว';
            for (const label of deleted ? [] : row.id === managerId ? ['แก้ชื่อ'] : ['แก้ชื่อ',row.active ? 'ระงับ' : 'เปิดใช้งาน']) {
                const button = document.createElement('button');
                button.textContent = label;
                button.onclick = () => show(label, row);
                item.lastChild.append(button);
                if (label === 'แก้ชื่อ' && row.id !== managerId && row.email && row.active) {
                    const password = document.createElement('button');
                    password.textContent = 'จัดการรหัสผ่าน';
                    password.onclick = () => openPassword(row);
                    item.lastChild.append(password);
                }
            }
            const action = document.createElement('button');
            action.textContent = deleted ? 'กู้คืน' : 'ลบ';
            action.className = deleted ? 'primary' : 'danger';
            action.onclick = () => confirmTrash(row);
            if (row.id !== managerId) item.lastChild.append(action);
            list.append(item);
        }
    }

    function reload() {
        tab('users');
        run(async () => {
            rows = await request(api + '&order=created_at.desc', {token});
            draw();
            notify('');
        });
    }

    el('member-close').onclick = () => dialog.close();
    dialog.onclose = () => { if (!dialog.open) input.value = ''; };
    el('usage-tab').onclick = el('usage-reload').onclick = usage;
    el('password-tab').onclick = () => tab('password');
    el('logos-tab').onclick = () => tab('logos');
    el('users-tab').onclick = el('reload-members').onclick = reload;
    search.oninput = filter.onchange = draw;
    return {
        open() { el('admin-tabs').hidden = false; tab('logos'); },
        clear() {
            daily={};
            for (const id of ['dash-cards','dash-chart','dash-total','dash-top','dash-message']) el(id).replaceChildren();
            rows = [];
            exportRows.replaceChildren();
            el('exports-result').hidden = true;
            resetPreview();
            el('usage-data').hidden = true;
            el('usage-status').textContent = '';
            search.value = filter.value = input.value = '';
            dialog.close();
            trash.close();
            pw.close();
            el('member-heading').textContent = el('member-help').textContent = '';
            el('member-ok').onclick = null;
            draw();
            tab('logos');
            el('admin-tabs').hidden = true;
        }
    };
})();
