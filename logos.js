'use strict';

const LogoLibrary = (() => {
    const project = 'https://blrvpiyzdcghrkccrjqm.supabase.co';
    const apikey = 'sb_publishable_iHtBHISGGxxhlCDbsR7PpA_wbix-Bf5';
    const objects = '/storage/v1/object';
    const bucket = 'qr-brand-logos';
    const catalog = '/rest/v1/qr_logo_catalog?id=eq.1';

    async function request(path, { method = 'GET', token, body, headers = {}, keepalive = false, binary = false } = {}) {
        const options = { method, keepalive, headers: { apikey, ...headers }, signal: AbortSignal.timeout(25000) };
        if (token) options.cache = 'no-store';
        if (token) options.headers.Authorization = 'Bearer ' + token;
        if (!token && path === '/functions/v1/qr-name-login') options.headers.Authorization = 'Bearer ' + apikey;
        if (body instanceof Blob) {
            options.body = body;
            options.headers['Content-Type'] = body.type;
        } else if (body !== undefined) {
            options.body = JSON.stringify(body);
            options.headers['Content-Type'] = 'application/json';
        }
        const response = await fetch(project + path, options);
        if (!response.ok) {
            const error = new Error('Supabase ' + response.status);
            error.status = response.status;
            if (path.startsWith('/auth/v1/')) {
                const details = await response.json().catch(()=>null);
                error.code = details?.error_code || details?.code;
            }
            throw error;
        }
        if (binary) return response.blob();
        return response.status === 204 || path === '/rest/v1/rpc/qr_record_export' ? null : response.json();
    }

    function imageUrl(file) {
        return project + objects + '/public/' + bucket + '/' + encodeURIComponent(file.name)
            + '?v=' + encodeURIComponent(file.updated_at || file.id);
    }

    async function listFiles() {
        const files = [];
        const limit = 100;
        for (let offset = 0; ; offset += limit) {
            const page = await request(objects + '/list/' + bucket, {
                method: 'POST', body: { prefix: '', limit, offset, sortBy: { column: 'name', order: 'asc' } }
            });
            files.push(...page.filter(file => file.id && /\.(jpe?g|png|webp)$/i.test(file.name)));
            if (page.length < limit) break;
        }
        return files.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    }

    // Storage เป็นแหล่งรายการไฟล์จริงเสมอ รูปที่เพิ่มผ่าน Dashboard จะต่อท้าย
    async function load(requireCatalog = false) {
        const [files, settings] = await Promise.all([
            listFiles(),
            request(catalog + '&select=items,revision').catch(error => {
                if (requireCatalog) throw error;
                return [];
            })
        ]);
        const row = settings[0];
        if (requireCatalog && !row) throw new Error('Missing logo catalog');
        const byName = new Map(files.map(file => [file.name, file]));
        const ordered = [];
        for (const item of row?.items || []) {
            const file = byName.get(item?.name);
            if (!file || typeof item.label !== 'string' || !item.label.trim()) continue;
            ordered.push({ ...file, label: item.label });
            byName.delete(file.name);
        }
        for (const file of byName.values()) {
            const label = file.name.replace(/\.[^.]+$/, '').replace(/^\d+[-_ ]+/, '').replace(/_/g, ' ');
            ordered.push({ ...file, label });
        }
        return { files: ordered, revision: row?.revision };
    }

    return { load, imageUrl, request, objects, bucket, catalog };
})();
