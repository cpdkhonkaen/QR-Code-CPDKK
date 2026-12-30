'use strict';
const Workspace = (() => {
    const el = id => document.getElementById(id);
    const request = LogoLibrary.request;
    const account = () => QrSession.account;
    const rpc = (op,p={},user=account()) => request('/rest/v1/rpc/qr_tools',{token:user.token,method:'POST',body:{op,p}});
    const bucket = '/storage/v1/object/qr-private-images';
    function safe(raw) {
        try {
            const u = new URL(raw);
            return ['http:','https:'].includes(u.protocol) && !u.username && !u.password &&
                /^[a-z0-9.-]+\.[a-z]{2,63}$/.test(u.hostname) &&
                !/(^|\.)(local|localhost|internal|invalid|test|onion)$/.test(u.hostname) &&
                !/\.(exe|scr|msi|bat|cmd|apk|ps1)$/i.test(decodeURIComponent(u.pathname)) &&
                !/[\u202a-\u202e\u2066-\u2069]/.test(decodeURIComponent(u.href));
        } catch { return false; }
    }
    function csv(name,rows) {
        const cell = v => {
            let s = String(v ?? '');
            if (/^\s*[=+\-@]|^[\t\r\n]/.test(s)) s="'"+s;
            return '"'+s.replaceAll('"','""')+'"';
        };
        const link = document.createElement('a');
        link.href=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
        link.download=name+'.csv';
        document.body.append(link); link.click(); link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    async function all(path,user) {
        const rows=[];
        while (account()===user) {
            const part=await request(path+'&limit=250&offset='+rows.length,{token:user.token});
            if (account()!==user) break;
            rows.push(...part);
            if (part.length<250) return rows;
        }
        throw Error();
    }
    async function maintain(user) {
        const paths=await rpc('maintenance',{},user);
        if (account()===user && paths.length) await request(bucket,{token:user.token,method:'DELETE',body:{prefixes:paths}});
    }
    async function image(user,id) {
        const [item]=await request('/rest/v1/qr_history?select=image_data,image_key&id=eq.'+id,{token:user.token});
        if (!item || account()!==user) throw Error();
        if (item.image_key) {
            const blob=await request('/storage/v1/object/authenticated/qr-private-images/'+user.id+'/'+item.image_key+'.png',{token:user.token,binary:true});
            if (blob.type!=='image/png') throw Error();
            return readLogo(blob);
        }
        if (!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(item.image_data)) throw Error();
        return item.image_data;
    }
    async function profile(password=false) {
        const user=account();
        if (!user) return;
        const form=document.createElement('form');
        form.className='member-form';
        const fields=password ? [['รหัสผ่านเดิม'],['รหัสผ่านใหม่ อย่างน้อย 8 ตัว'],['ยืนยันรหัสผ่านใหม่']] :
            [['ชื่อ–นามสกุล',user.display_name],['ตำแหน่ง',user.job_title],['กลุ่มงาน',user.work_group]];
        const inputs=fields.map(([label,value],i)=>{
            const wrap=document.createElement('label'),input=document.createElement('input');
            wrap.textContent=label;
            input.type=password?'password':'text';
            input.autocomplete=password?(i?'new-password':'current-password'):'off';
            if (!password) input.maxLength=i?120:80;
            input.value=value || '';
            wrap.append(input);form.append(wrap);return input;
        });
        form.onsubmit=e=>e.preventDefault();
        const answer=await Swal.fire({title:password?'เปลี่ยนรหัสผ่าน':'โปรไฟล์ของฉัน',html:form,
            showDenyButton:!password,denyButtonText:'เปลี่ยนรหัสผ่าน',denyButtonColor:'#475569',
            showCancelButton:true,cancelButtonText:'ปิด',confirmButtonText:'บันทึก',confirmButtonColor:'#047857',
            showLoaderOnConfirm:true,allowOutsideClick:()=>!Swal.isLoading(),
            preConfirm:async()=>{
                if (account()!==user) return false;
                const [a,b,c]=inputs.map(i=>password?i.value:i.value.trim());
                if (!a||!b||!c) return Swal.showValidationMessage('กรอกข้อมูลให้ครบทุกช่อง');
                try {
                    if (password) {
                        if (b.length<8||b!==c||a===b) return Swal.showValidationMessage('ตรวจรหัสใหม่และช่องยืนยันอีกครั้ง');
                        await request('/auth/v1/user',{method:'PUT',token:user.token,body:{current_password:a,password:b}});
                    } else {
                        await rpc('profile',{name:a,job:b,team:c},user);
                        if (user!==account()) return false;
                        Object.assign(user,{display_name:a,job_title:b,work_group:c});
                        el('my-display').textContent='สวัสดี '+a;
                    }
                    return true;
                } catch { Swal.showValidationMessage(password?'เปลี่ยนไม่ได้ ตรวจรหัสเดิมหรือลองเข้าสู่ระบบใหม่':'บันทึกไม่ได้ กรุณาลองอีกครั้ง'); }
            }});
        if (answer.isDenied) return profile(true);
        if (answer.isConfirmed) Toast.fire({icon:'success',title:password?'เปลี่ยนรหัสผ่านแล้ว':'บันทึกโปรไฟล์แล้ว'});
    }
    el('profile-open').onclick=el('my-display').onclick=()=>profile();
    async function bin() {
        const user=account();
        if (!user) return;
        try {
            const rows=await rpc('bin',{},user);
            if (account()!==user) return;
            const box=document.createElement('div');
            box.textContent=rows.length?'กู้คืนได้ภายใน 30 วัน'+(user.admin?' • รวมลิงก์สั้นทุกบัญชี':''):'ถังขยะว่าง';
            for (const row of rows) {
                const line=document.createElement('div'),info=document.createElement('div'),small=document.createElement('small'),btn=document.createElement('button');
                line.className='trash-row';
                info.textContent=(row.slug?'ลิงก์ • '+row.slug+' • ':'QR • ')+row.title;
                small.textContent='กู้คืนก่อน '+new Date(row.expires).toLocaleString('th-TH');
                info.append(small);
                btn.textContent='กู้คืน';
                btn.onclick=async()=>{
                    if (account()!==user) return;
                    btn.disabled=true;
                    try {
                        if (!await rpc(row.slug?'restore-link':'restore-history',{id:row.id},user)) throw Error();
                        if (account()!==user) return;
                        Swal.close();
                        Toast.fire({icon:'success',title:'กู้คืนแล้ว'});
                        if (el('section-short').classList.contains('active')) DynamicQR.load(true);
                        else el('my-refresh').click();
                    } catch { btn.disabled=false; Swal.showValidationMessage('กู้คืนไม่ได้ กรุณาตรวจสอบวันหมดอายุ'); }
                };
                line.append(info,btn);box.append(line);
            }
            Swal.fire({title:'ถังขยะ',html:box,confirmButtonText:'ปิด',confirmButtonColor:'#047857'});
        } catch { Swal.fire('เปิดถังขยะไม่ได้ กรุณาลองใหม่'); }
    }
    document.querySelectorAll('[data-bin]').forEach(b=>b.onclick=bin);
    let install;
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e;});
    el('install-app').onclick=async()=>{
        if (install) { const p=install;install=null;await p.prompt();return; }
        Swal.fire('ติดตั้ง CPDKK Smart Tools','iPhone หรือ iPad เปิดใน Safari แล้วกดแชร์ → เพิ่มไปยังหน้าจอโฮม ส่วน Chrome หรือ Edge กดเมนู → ติดตั้งแอปหรือเพิ่มในหน้าจอหลัก หากติดตั้งแล้วให้เปิดจากไอคอนแอป','info');
    };
    return {safe,csv,all,rpc,maintain,image,bucket};
})();
