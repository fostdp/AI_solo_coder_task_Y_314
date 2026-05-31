(function() {
const { AncientMetallurgyFramework, MaterialProperties } = window;

const CastingPhase = {
    IDLE: 'idle',
    POURING: 'pouring',
    FILLING: 'filling',
    COOLING: 'cooling',
    DONE: 'done'
};

class CastingStateMachine {
    constructor() {
        this.reset();
    }

    reset() {
        this.phase = CastingPhase.IDLE;
        this.temperature = 232;
        this.coolingRate = 5;
        this.moldType = 'vessel';
        this.currentTemp = 232;
        this.fillLevel = 0;
        this.solidifyLevel = 0;
        this.time = 0;
        this.elapsed = 0;
        this.results = null;
        this.framework = null;
        this.simResult = null;
        this.coolingStartTime = 0;
        this.pourStartTime = 0;
        this.fillDuration = 3;
        this.maxFill = 1;
    }

    start(temperature, coolingRate, moldType) {
        this.reset();
        this.temperature = temperature;
        this.coolingRate = coolingRate;
        this.moldType = moldType;
        this.currentTemp = temperature;
        this.framework = new AncientMetallurgyFramework(MaterialProperties.tin);
        this.simResult = this.framework.simulate({ temperature, coolingRate, moldType });
        this.maxFill = Math.min(1, this.simResult.fluidity.maxFillLevel);
        this.results = {
            coolingRate,
            grainSize: this.simResult.grainStructure.austeniteGrainSize,
            gloss: this.simResult.surfaceQuality.gloss,
            integrity: this.simResult.overallQuality.integrityScore,
            shrinkage: this.simResult.solidification.shrinkage,
            solidificationTime: this.simResult.solidification.totalTime,
            fillLevelFinal: this.simResult.fluidity.maxFillLevel
        };
        this.phase = CastingPhase.POURING;
        this.pourStartTime = this.time;
    }

    update(dt) {
        this.time += dt;

        switch (this.phase) {
            case CastingPhase.IDLE:
                this._updateIdle(dt);
                break;
            case CastingPhase.POURING:
                this._updatePouring(dt);
                break;
            case CastingPhase.FILLING:
                this._updateFilling(dt);
                break;
            case CastingPhase.COOLING:
                this._updateCooling(dt);
                break;
            case CastingPhase.DONE:
                break;
        }
    }

    _updateIdle(dt) {
        this.currentTemp = this.temperature + Math.sin(this.time * 2) * 2;
    }

    _updatePouring(dt) {
        const progress = (this.time - this.pourStartTime) / this.fillDuration;
        this.fillLevel = Math.min(this.maxFill, Math.min(1, progress * 1.1));

        if (progress >= 1 || this.fillLevel >= this.maxFill) {
            this.fillLevel = this.maxFill;
            this.phase = CastingPhase.COOLING;
            this.coolingStartTime = this.time;
        }
    }

    _updateFilling(dt) {
    }

    _updateCooling(dt) {
        this.elapsed = this.time - this.coolingStartTime;

        if (this.simResult && this.simResult.coolingHistory) {
            const history = this.simResult.coolingHistory;
            if (this.elapsed < history[history.length - 1].time) {
                for (let i = 0; i < history.length - 1; i++) {
                    if (this.elapsed >= history[i].time && this.elapsed <= history[i + 1].time) {
                        const t = (this.elapsed - history[i].time) / (history[i + 1].time - history[i].time);
                        this.currentTemp = history[i].temp + (history[i + 1].temp - history[i].temp) * t;
                        const solidFrac = history[i].solidFrac + (history[i + 1].solidFrac - history[i].solidFrac) * t;
                        this.solidifyLevel = solidFrac;
                        break;
                    }
                }
            } else {
                this.currentTemp = history[history.length - 1].temp;
                this.solidifyLevel = 1;
            }

            if (this.elapsed >= this.simResult.solidification.totalTime) {
                this.solidifyLevel = 1;
                this.currentTemp = this.simResult.solidification.solidusTemp;
                this.phase = CastingPhase.DONE;
            }
        }
    }

    getCurrentCoolingGlossPoint() {
        if (!this.simResult || !this.simResult.surfaceQuality) return null;
        const coolingGlossMap = this.simResult.surfaceQuality.coolingGlossMap;
        if (!coolingGlossMap || coolingGlossMap.length === 0) return null;

        for (let i = 0; i < coolingGlossMap.length - 1; i++) {
            if (this.elapsed >= coolingGlossMap[i].time && this.elapsed <= coolingGlossMap[i + 1].time) {
                const t = (this.elapsed - coolingGlossMap[i].time) / (coolingGlossMap[i + 1].time - coolingGlossMap[i].time);
                const g = coolingGlossMap[i].gloss !== null && coolingGlossMap[i + 1].gloss !== null
                    ? coolingGlossMap[i].gloss + (coolingGlossMap[i + 1].gloss - coolingGlossMap[i].gloss) * t
                    : null;
                const r = coolingGlossMap[i].reflectivity !== null && coolingGlossMap[i + 1].reflectivity !== null
                    ? coolingGlossMap[i].reflectivity + (coolingGlossMap[i + 1].reflectivity - coolingGlossMap[i].reflectivity) * t
                    : null;
                return {
                    time: this.elapsed,
                    temp: this.currentTemp,
                    gloss: g,
                    reflectivity: r,
                    solidFrac: this.solidifyLevel
                };
            }
        }
        const last = coolingGlossMap[coolingGlossMap.length - 1];
        return {
            time: this.elapsed,
            temp: this.currentTemp,
            gloss: last.gloss,
            reflectivity: last.reflectivity,
            solidFrac: this.solidifyLevel
        };
    }

    getCoolingCurveForChart() {
        if (!this.simResult || !this.simResult.coolingHistory) return [];
        return this.simResult.coolingHistory.map(h => ({
            time: h.time,
            temp: h.temp,
            solidFrac: h.solidFrac
        }));
    }

    getGlossCurveForChart() {
        if (!this.simResult || !this.simResult.surfaceQuality) return [];
        const coolingGlossMap = this.simResult.surfaceQuality.coolingGlossMap || [];
        return coolingGlossMap.map(p => ({
            time: p.time,
            temp: p.temp,
            gloss: p.gloss,
            reflectivity: p.reflectivity,
            solidFrac: p.solidFrac
        })).filter(p => p.gloss !== null);
    }

    getGrainCurveForChart() {
        if (!this.simResult || !this.simResult.grainStructure) return [];
        const coolingGrainMap = this.simResult.grainStructure.coolingGrainMap || [];
        return coolingGrainMap.map(p => ({
            time: p.time,
            temp: p.temp,
            grainSize: p.grainSize,
            solidFrac: p.solidFrac
        })).filter(p => p.grainSize !== null);
    }

    isDone() {
        return this.phase === CastingPhase.DONE;
    }

    isActive() {
        return this.phase === CastingPhase.POURING || 
               this.phase === CastingPhase.FILLING || 
               this.phase === CastingPhase.COOLING;
    }

    exportForDatabase() {
        if (!this.framework) return null;
        return this.framework.exportToDatabase();
    }
}

window.CastingStateMachine = CastingStateMachine;
window.CastingPhase = CastingPhase;

})();
