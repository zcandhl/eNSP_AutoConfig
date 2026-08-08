/* API 封装 */
var Api = {
    async post(url, body) {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        });
        return res.json();
    },
    async get(url) {
        const res = await fetch(url);
        return res.json();
    },
    previewConfig(tech, params, device_type) {
        return this.post('/api/preview_config', { tech, params, device_type });
    },
    techGuide(tech) {
        return this.get('/api/tech_guide/' + encodeURIComponent(tech));
    },
    allTechGuides() {
        return this.get('/api/tech_guide');
    }
};
