(function() {
const API_BASE = 'http://localhost:3005/api';

class ApiService {
    async _request(method, endpoint, data = null) {
        const options = {
            method,
            headers: {
                'Content-Type': 'application/json',
            }
        };
        if (data && method !== 'GET') {
            options.body = JSON.stringify(data);
        }
        try {
            const response = await fetch(`${API_BASE}${endpoint}`, options);
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || `HTTP ${response.status}`);
            }
            return result;
        } catch (error) {
            console.error(`API Error [${method} ${endpoint}]:`, error);
            throw error;
        }
    }

    async saveProcessParams(params) {
        return this._request('POST', '/params', params);
    }

    async getProcessParams() {
        return this._request('GET', '/params');
    }

    async getParamById(id) {
        return this._request('GET', `/params/${id}`);
    }

    async saveSnapshot(snapshot) {
        return this._request('POST', '/snapshots', snapshot);
    }

    async getSnapshots() {
        return this._request('GET', '/snapshots');
    }

    async getSnapshotById(id) {
        return this._request('GET', `/snapshots/${id}`);
    }

    async getArtifacts() {
        return this._request('GET', '/artifacts');
    }

    async getArtifactById(id) {
        return this._request('GET', `/artifacts/${id}`);
    }

    async searchArtifacts(criteria) {
        const query = new URLSearchParams(criteria).toString();
        return this._request('GET', `/artifacts/search?${query}`);
    }

    async matchArtifactToCasting(castingData) {
        return this._request('POST', '/artifacts/match', castingData);
    }

    async analyzeGloss(snapshotId, snapshotData) {
        return this._request('POST', `/gloss/analyze/${snapshotId}`, snapshotData);
    }

    async getGlossAnalysis(snapshotId) {
        return this._request('GET', `/gloss/snapshot/${snapshotId}`);
    }

    async getAllGlossAnalysis() {
        return this._request('GET', '/gloss');
    }

    async generateGlossCurve(params) {
        const query = new URLSearchParams(params).toString();
        return this._request('GET', `/gloss/curve?${query}`);
    }

    async getRecipes() {
        return this._request('GET', '/recipes');
    }

    async getRecipeById(id) {
        return this._request('GET', `/recipes/${id}`);
    }

    async getHealth() {
        return this._request('GET', '/health');
    }
}

const apiService = new ApiService();
window.apiService = apiService;
window.ApiService = ApiService;

})();
