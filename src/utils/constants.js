(function() {
    const TIN_MELTING = 232;

    const MaterialProperties = {
        tin: {
            name: 'Pure Tin (古代锡)',
            meltingPoint: 232,
            boilingPoint: 2602,
            densitySolid: 7.265,
            densityLiquid: 6.99,
            volumetricShrinkage: 0.0038,
            thermalConductivity: 67,
            specificHeat: 0.23,
            latentHeat: 59,
            viscosity: 0.002
        }
    };

    const MoldDefinitions = {
        vessel: {
            name: '鼎形器',
            outer: [[0.30,0.15],[0.25,0.30],[0.22,0.55],[0.26,0.75],[0.24,0.80],[0.76,0.80],[0.74,0.75],[0.78,0.55],[0.75,0.30],[0.70,0.15]],
            inner: [[0.33,0.20],[0.29,0.40],[0.27,0.55],[0.30,0.72],[0.32,0.77],[0.68,0.77],[0.70,0.72],[0.73,0.55],[0.71,0.40],[0.67,0.20]],
            fillPath: [[0.33,0.20],[0.29,0.40],[0.27,0.55],[0.30,0.72],[0.32,0.77],[0.68,0.77],[0.70,0.72],[0.73,0.55],[0.71,0.40],[0.67,0.20]],
            legs: true,
            handles: true
        },
        cup: {
            name: '杯形器',
            outer: [[0.38,0.12],[0.34,0.20],[0.32,0.50],[0.36,0.70],[0.38,0.78],[0.62,0.78],[0.64,0.70],[0.68,0.50],[0.66,0.20],[0.62,0.12]],
            inner: [[0.41,0.16],[0.38,0.25],[0.36,0.50],[0.39,0.68],[0.41,0.74],[0.59,0.74],[0.61,0.68],[0.64,0.50],[0.62,0.25],[0.59,0.16]],
            fillPath: [[0.41,0.16],[0.38,0.25],[0.36,0.50],[0.39,0.68],[0.41,0.74],[0.59,0.74],[0.61,0.68],[0.64,0.50],[0.62,0.25],[0.59,0.16]],
            legs: false,
            handles: false
        },
        bowl: {
            name: '碗形器',
            outer: [[0.25,0.25],[0.22,0.45],[0.24,0.65],[0.30,0.78],[0.70,0.78],[0.76,0.65],[0.78,0.45],[0.75,0.25]],
            inner: [[0.28,0.30],[0.26,0.45],[0.28,0.60],[0.33,0.73],[0.67,0.73],[0.72,0.60],[0.74,0.45],[0.72,0.30]],
            fillPath: [[0.28,0.30],[0.26,0.45],[0.28,0.60],[0.33,0.73],[0.67,0.73],[0.72,0.60],[0.74,0.45],[0.72,0.30]],
            legs: false,
            handles: false
        },
        plate: {
            name: '盘形器',
            outer: [[0.18,0.38],[0.20,0.48],[0.25,0.56],[0.35,0.62],[0.50,0.64],[0.65,0.62],[0.75,0.56],[0.80,0.48],[0.82,0.38],[0.80,0.34],[0.75,0.32],[0.65,0.30],[0.50,0.29],[0.35,0.30],[0.25,0.32],[0.20,0.34]],
            inner: [[0.22,0.39],[0.24,0.46],[0.29,0.53],[0.38,0.58],[0.50,0.60],[0.62,0.58],[0.71,0.53],[0.76,0.46],[0.78,0.39],[0.76,0.36],[0.71,0.34],[0.62,0.33],[0.50,0.32],[0.38,0.33],[0.29,0.34],[0.24,0.36]],
            fillPath: [[0.22,0.39],[0.24,0.46],[0.29,0.53],[0.38,0.58],[0.50,0.60],[0.62,0.58],[0.71,0.53],[0.76,0.46],[0.78,0.39],[0.76,0.36],[0.71,0.34],[0.62,0.33],[0.50,0.32],[0.38,0.33],[0.29,0.34],[0.24,0.36]],
            legs: false,
            handles: false
        }
    };

    const ColorUtils = {
        lerpColor(c1, c2, t) {
            t = Math.max(0, Math.min(1, t));
            const r1 = parseInt(c1.slice(1,3), 16);
            const g1 = parseInt(c1.slice(3,5), 16);
            const b1 = parseInt(c1.slice(5,7), 16);
            const r2 = parseInt(c2.slice(1,3), 16);
            const g2 = parseInt(c2.slice(3,5), 16);
            const b2 = parseInt(c2.slice(5,7), 16);
            const r = Math.round(r1 + (r2 - r1) * t);
            const g = Math.round(g1 + (g2 - g1) * t);
            const b = Math.round(b1 + (b2 - b1) * t);
            return `rgb(${r},${g},${b})`;
        },

        getTinColor(temp, solidifyPct) {
            if (solidifyPct >= 1) {
                return this.lerpColor('#b8b8c8', '#e0e0ee', 0.5 + Math.random() * 0.1);
            }
            if (temp > TIN_MELTING + 100) return this.lerpColor('#ffcc44', '#ff8800', (temp - TIN_MELTING - 100) / 200);
            if (temp > TIN_MELTING + 30) return this.lerpColor('#ddcc66', '#ffcc44', (temp - TIN_MELTING - 30) / 70);
            if (temp > TIN_MELTING) return this.lerpColor('#cccc99', '#ddcc66', (temp - TIN_MELTING) / 30);
            if (temp > TIN_MELTING - 20) return this.lerpColor('#bbbbcc', '#cccc99', (temp - TIN_MELTING + 20) / 20);
            return this.lerpColor('#a0a0b8', '#bbbbcc', Math.max(0, temp) / (TIN_MELTING - 20));
        },

        getGlossColor(gloss) {
            if (gloss >= 70) return this.lerpColor('#f0c860', '#ffd700', (gloss - 70) / 30);
            if (gloss >= 50) return this.lerpColor('#e0c040', '#f0c860', (gloss - 50) / 20);
            if (gloss >= 30) return this.lerpColor('#c0a070', '#e0c040', (gloss - 30) / 20);
            return this.lerpColor('#806040', '#c0a070', gloss / 30);
        },

        getQualityColor(score) {
            if (score >= 80) return '#60d060';
            if (score >= 50) return '#e0c040';
            return '#e06040';
        }
    };

    const MathUtils = {
        clamp(value, min, max) {
            return Math.max(min, Math.min(max, value));
        },

        lerp(a, b, t) {
            return a + (b - a) * t;
        },

        round(value, decimals = 2) {
            const factor = Math.pow(10, decimals);
            return Math.round(value * factor) / factor;
        },

        randomRange(min, max) {
            return min + Math.random() * (max - min);
        }
    };

    window.TIN_MELTING = TIN_MELTING;
    window.MaterialProperties = MaterialProperties;
    window.MoldDefinitions = MoldDefinitions;
    window.ColorUtils = ColorUtils;
    window.MathUtils = MathUtils;
})();
