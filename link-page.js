'use strict';
const LinkPage = (() => {
    // Only the stable go.html#UUID is shared. The payload stays in the Dynamic QR record.
    const prefix = 'https://cpdkhonkaen.github.io/QR-Code-CPDKK/#smart-page-v1.';
    const is = value => typeof value === 'string' && value.startsWith(prefix);
    const themes = ['jade','blue','plum'];
    const limit = 10;
    function valid(raw) {
        try {
            if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw) || /\s/.test(raw)) return false;
            const u = new URL(raw);
            return !u.username && !u.password && /^[a-z0-9.-]+\.[a-z]{2,63}$/.test(u.hostname) &&
                !/(^|\.)(localhost|local|internal|invalid|test|onion)$/.test(u.hostname) &&
                !['cpdkk.pages.dev','bit.ly','tinyurl.com','t.co','is.gd','shorturl.at','cutt.ly'].includes(u.hostname) &&
                !(u.hostname==='cpdkhonkaen.github.io' && /^\/QR-Code-CPDKK\/(go\.html|s)(\/|$)/i.test(u.pathname)) &&
                !/\.(exe|scr|msi|bat|cmd|apk|ps1)$/i.test(decodeURIComponent(u.pathname)) &&
                !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(decodeURIComponent(u.href));
        } catch { return false; }
    }
    function check(p) {
        const ok = (s,n) => typeof s==='string' && s.trim() && s.length<=n;
        if (!ok(p?.title,120) || typeof p.desc!=='string' || p.desc.length>300 ||
            !themes.includes(p.theme) || !Array.isArray(p.links) || !p.links.length ||
            p.links.length>limit || !p.links.every(l=>ok(l?.label,80) && valid(l.url))) {
            throw Error('กรุณาตรวจชื่อหน้า ชื่อปุ่ม และ URL ของทุกลิงก์');
        }
        return p;
    }
    function encode(p) {
        const bytes = new TextEncoder().encode(JSON.stringify(check(p)));
        if (prefix.length + Math.ceil(bytes.length*4/3) > 8192) throw Error('ข้อมูลรวมยาวเกินไป กรุณาลดข้อความหรือความยาวลิงก์');
        return prefix+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    }
    function decode(value) {
        if (!is(value) || value.length>8192) throw Error();
        const binary=atob(value.slice(prefix.length).replaceAll('-','+').replaceAll('_','/'));
        return check(JSON.parse(new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)))));
    }
    function node(tag,cls,text) {
        const n=document.createElement(tag);
        n.className=cls;
        if (text!=null) n.textContent=text;
        return n;
    }
    function render(p,preview=false) {
        const card=node('article','lp-card lp-'+p.theme);
        const head=node('header','lp-head');
        head.append(node('span','lp-brand','SMART LINK PAGE'),node(preview?'h3':'h1','',p.title || 'ชื่อหน้าของคุณ'));
        if (p.desc) head.append(node('p','',p.desc));
        card.append(head);
        p.links.forEach(({label,url},i)=>{
            const safe=valid(url);
            const button=node(preview || !safe?'div':'a','lp-link');
            if (safe && !preview) {
                button.href=url;
                button.target='_blank';
                button.rel='noopener noreferrer';
            }
            const name=node('span','');
            name.append(node('strong','',label || 'ชื่อปุ่ม'),node('small','',safe?new URL(url).hostname:'ระบุ URL เว็บไซต์'));
            button.append(node('b','',String(i+1).padStart(2,'0')),name,node('span','lp-arrow','↗'));
            card.append(button);
        });
        card.append(node('footer','','ตรวจสอบชื่อเว็บไซต์ก่อนเปิดลิงก์ · CPDKK Smart Tools'));
        return card;
    }
    return {is,valid,limit,encode,decode,render};
})();
