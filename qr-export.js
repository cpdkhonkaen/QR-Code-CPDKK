'use strict';

const QRExport = (() => {
    const el = id => document.getElementById(id);
    const preview = el('qr-code-wrapper');
    const dimensions = el('export-dimensions'), status = el('export-status');
    const buttons = document.querySelectorAll('[data-export]');
    let size = 600, version = 0, timer, prepared, logoCache;

    function options() {
        return {
            light:el('qrColorLight').value, dark:el('qrColorDark').value,
            dots:el('dotsType').value, corners:el('cornersType').value, border:el('qr-border').value,
            logoSize:Number(el('logoSize').value), caption:el('qrCaption').value.trim(),
            captionColor:el('qrCaptionColor').value, captionSize:el('qrCaptionSize').value
        };
    }

    function choose(value) {
        if (!QRRender.sizes.includes(Number(value))) return;
        size = Number(value);
        for (const button of document.querySelectorAll('.qr-size-btn')) {
            const active = Number(button.dataset.size) === size;
            button.setAttribute('aria-pressed', String(active));
            for (const token of ['active-size','theme-border','theme-bg-soft','theme-text-solid']) {
                button.classList.toggle(token,active);
            }
        }
        update();
    }

    const weight = blob => blob.size < 1e6 ? (blob.size/1000).toFixed(1)+' KB' : (blob.size/1e6).toFixed(2)+' MB';

    function update() {
        if (!QrSession.account?.token) return;
        const id = ++version;
        clearTimeout(timer);
        prepared = null;
        const data = getQRData();
        const config = options();
        const source = uploadedLogo;
        const resolution = size;
        dimensions.textContent = 'ไฟล์จริง '+size+' × '+size+' px';
        status.textContent = data ? 'กำลังเตรียมไฟล์…' : 'กรอกข้อมูลเพื่อดูขนาดไฟล์';
        status.classList.remove('text-amber-800');
        buttons.forEach(b => b.disabled = true);
        el('qr-empty-state').classList.toggle('hidden',!!data);
        el('tracking-notice').classList.toggle('hidden',!data);
        if (!source) logoCache = null;
        if (!data) { preview.replaceChildren(); return; }
        timer = setTimeout(async () => {
            try {
                if (source && logoCache?.src !== source) {
                    const img = await QRRender.logoSource(source);
                    if (version !== id) return;
                    logoCache = img;
                }
                const logo = logoCache;
                const matrix = QRRender.encode(data, !!logo);
                if (config.caption && document.fonts) await document.fonts.load('bold 16px Sarabun');
                if (id !== version) return;
                // The screen and the downloaded image have independent module grids.
                const display = QRRender.render(matrix,config,logo,300);
                const img = new Image();
                img.alt = 'พรีวิว QR Code';
                img.src = URL.createObjectURL(new Blob([display.svg],{type:'image/svg+xml'}));
                img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
                preview.replaceChildren(img);
                const output = QRRender.render(matrix,config,logo,resolution);
                const files = await QRRender.files(output,data);
                if (version !== id) return;
                prepared = {...files,data,config,source,resolution};
                status.textContent = 'PNG '+weight(files.png)+' · SVG '+weight(files.svg)+' · '+
                    (files.verified ? 'ตรวจสแกนผ่าน' : 'อ่าน QR ไม่ได้ ลองลดโลโก้หรือเพิ่มความต่างของสี');
                status.classList.toggle('text-amber-800',!files.verified);
                buttons.forEach(b => b.disabled = false);
            } catch (err) {
                if (id !== version) return;
                preview.replaceChildren();
                status.textContent = err.message || 'สร้างไฟล์ไม่ได้ กรุณาตรวจข้อมูล';
                status.classList.add('text-amber-800');
            }
        },120);
    }

    // The save trigger and download request share an ID to avoid double counting.
    async function countExport(kind, ext, entry) {
        const event_key = crypto.randomUUID();
        if (entry) entry.data.export_key = event_key;
        const record = () => LogoLibrary.request('/rest/v1/rpc/qr_record_export',{
            method:'POST', token:QrSession.account?.token, keepalive:true,
            body:{event_key,qr_kind:kind,file_type:ext}
        });
        try { await record(); }
        catch (err) {
            if (err.status && err.status < 500) throw err;
            await record();
        }
    }

    function download(ext) {
        if (!QrSession.account?.token) return;
        const job = prepared;
        if (!job || job.data !== getQRData() || job.source !== uploadedLogo ||
            JSON.stringify(job.config) !== JSON.stringify(options())) {
            update();
            return Toast.fire({icon:'info', title:'กรุณารอเตรียมไฟล์แล้วกดอีกครั้ง'});
        }
        if (!job.verified && !confirm('ระบบอ่าน QR นี้ไม่สำเร็จ แนะนำให้ลดโลโก้หรือปรับสี ยังต้องการดาวน์โหลดหรือไม่?')) return;
        const kind = currentType;
        if (kind === 'url' && !Workspace.safe(job.data)) return Swal.fire('ตรวจสอบลิงก์ก่อนสร้าง QR','ใช้ URL เว็บไซต์สาธารณะ http หรือ https โดยไม่มีรหัสผ่านหรือไฟล์ติดตั้ง','warning');
        let entry = typeof QrHistory !== 'undefined' && QrHistory.snapshot(ext,job.data);
        if (entry && kind === 'wifi' && !confirm('ภาพนี้มีข้อมูลเข้าใช้ Wi-Fi ต้องการเก็บในประวัติด้วยไหม? กดยกเลิกเพื่อดาวน์โหลดอย่างเดียว')) entry = null;
        // Keep the actual download synchronous with the user gesture on mobile.
        const link = document.createElement('a');
        link.href = URL.createObjectURL(job[ext]);
        link.download = 'QR_'+job.resolution+'px_'+Date.now()+'.'+ext;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href),60000);
        countExport(kind,ext,entry).catch(() => console.warn('บันทึกสถิติ QR ไม่สำเร็จ'));
        if (entry) return QrHistory.save(entry,job.png);
        return Toast.fire({icon:'success',title:'ดาวน์โหลด '+ext.toUpperCase()+' '+job.resolution+' × '+job.resolution+' px'});
    }
    return {choose,update,download};
})();
