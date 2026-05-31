(function() {
const { ColorUtils, MathUtils } = window;

class ParticleSystem {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.particles = [];
        this.smokeParticles = [];
        this.bubbles = [];
        this.heatWaves = [];
        this.grainPoints = [];
        this.maxParticles = 200;
        this.particlePool = [];
        this._initPool();
    }

    _initPool() {
        for (let i = 0; i < this.maxParticles; i++) {
            this.particlePool.push({
                x: 0, y: 0, vx: 0, vy: 0,
                life: 0, decay: 0, size: 0, color: '',
                type: 'spark', active: false
            });
        }
    }

    _getParticle() {
        return this.particlePool.find(p => !p.active) || {
            x: 0, y: 0, vx: 0, vy: 0,
            life: 0, decay: 0, size: 0, color: '',
            type: 'spark', active: false
        };
    }

    spawnSpark(x, y, intensity = 1) {
        for (let i = 0; i < Math.ceil(2 * intensity); i++) {
            const p = this._getParticle();
            p.x = x + (Math.random() - 0.5) * 30;
            p.y = y + Math.random() * 10;
            p.vx = (Math.random() - 0.5) * 4;
            p.vy = -Math.random() * 3 - 1;
            p.life = 1;
            p.decay = 0.02 + Math.random() * 0.03;
            p.size = 1 + Math.random() * 2;
            p.color = Math.random() > 0.5 ? '#ffcc44' : '#ff8833';
            p.type = 'spark';
            p.active = true;
            this.particles.push(p);
        }
    }

    spawnSmoke(x, y, intensity = 1) {
        if (Math.random() < 0.3 * intensity) {
            const p = this._getParticle();
            p.x = x + (Math.random() - 0.5) * 60;
            p.y = y - 10;
            p.vx = (Math.random() - 0.5) * 0.5;
            p.vy = -0.5 - Math.random() * 0.5;
            p.life = 1;
            p.decay = 0.008 + Math.random() * 0.005;
            p.size = 5 + Math.random() * 8;
            p.color = 'rgba(150,130,100,0.5)';
            p.type = 'smoke';
            p.active = true;
            this.smokeParticles.push(p);
        }
    }

    spawnBubble(x1, x2, y1, y2, intensity = 1) {
        if (Math.random() < 0.15 * intensity) {
            const p = this._getParticle();
            p.x = x1 + Math.random() * (x2 - x1);
            p.y = y2 - Math.random() * (y2 - y1) * 0.8;
            p.vy = -0.3 - Math.random() * 0.5;
            p.life = 1;
            p.decay = 0.015;
            p.size = 1.5 + Math.random() * 2.5;
            p.color = '#ffdd88';
            p.type = 'bubble';
            p.active = true;
            this.bubbles.push(p);
        }
    }

    spawnHeatWave(x, y, time) {
        for (let i = 0; i < 4; i++) {
            const waveY = y - 15 - i * 12 + Math.sin(time * 2 + i) * 5;
            const w = 30 + i * 15;
            this.heatWaves.push({
                x: x + Math.sin(time * 1.5 + i * 2) * 10,
                y: waveY,
                w, h: 4,
                life: 0.06,
                decay: 0.02
            });
        }
    }

    update(dt) {
        this.particles = this.particles.filter(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.05;
            p.life -= p.decay;
            const alive = p.life > 0;
            if (!alive) p.active = false;
            return alive;
        });

        this.smokeParticles = this.smokeParticles.filter(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.size += 0.1;
            p.life -= p.decay;
            const alive = p.life > 0;
            if (!alive) p.active = false;
            return alive;
        });

        this.bubbles = this.bubbles.filter(b => {
            b.y += b.vy;
            b.life -= b.decay;
            const alive = b.life > 0;
            if (!alive) b.active = false;
            return alive;
        });

        this.heatWaves = this.heatWaves.filter(h => {
            h.life -= h.decay;
            return h.life > 0;
        });
    }

    draw() {
        const ctx = this.ctx;
        
        this.heatWaves.forEach(h => {
            ctx.globalAlpha = h.life;
            ctx.fillStyle = '#ffaa44';
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.w, h.h, 0, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;

        this.particles.forEach(p => {
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;

        this.smokeParticles.forEach(p => {
            ctx.globalAlpha = p.life * 0.4;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;

        this.bubbles.forEach(b => {
            ctx.globalAlpha = b.life * 0.5;
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
            ctx.stroke();
        });
        ctx.globalAlpha = 1;
    }

    generateGrainTexture(inner, topY, botY, fillTopY, grainSize, solidifyPct) {
        const step = Math.max(3, grainSize * 2.5);
        const x1 = inner.reduce((min, [px]) => Math.min(min, px), 9999);
        const x2 = inner.reduce((max, [px]) => Math.max(max, px), 0);
        const ctx = this.ctx;
        
        ctx.globalAlpha = 0.08 + solidifyPct * 0.07;
        for (let y = fillTopY; y < botY; y += step) {
            for (let x = x1; x < x2; x += step) {
                const r = step * 0.3 + Math.random() * step * 0.2;
                ctx.strokeStyle = Math.random() > 0.5 ? '#888898' : '#707080';
                ctx.lineWidth = 0.5;
                ctx.beginPath();
                ctx.arc(x + Math.random() * 4, y + Math.random() * 4, r, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1;
    }

    clear() {
        this.particles.forEach(p => p.active = false);
        this.smokeParticles.forEach(p => p.active = false);
        this.bubbles.forEach(p => p.active = false);
        this.particles = [];
        this.smokeParticles = [];
        this.bubbles = [];
        this.heatWaves = [];
    }
}

window.ParticleSystem = ParticleSystem;

})();
