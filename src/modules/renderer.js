(function() {
const { MoldDefinitions, ColorUtils, MathUtils } = window;

class CanvasRenderer {
    constructor(canvas, particleSystem) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.particleSystem = particleSystem;
        this.width = canvas.width;
        this.height = canvas.height;
        this.dpr = window.devicePixelRatio || 1;
        this._setupHiDPI();
    }

    _setupHiDPI() {
        const { width, height } = this.canvas;
        this.canvas.style.width = width + 'px';
        this.canvas.style.height = height + 'px';
        this.canvas.width = width * this.dpr;
        this.canvas.height = height * this.dpr;
        this.ctx.scale(this.dpr, this.dpr);
        this.width = width;
        this.height = height;
    }

    clear() {
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    drawBackground() {
        const grd = this.ctx.createRadialGradient(
            this.width * 0.5, this.height * 0.5, 50,
            this.width * 0.5, this.height * 0.5, this.width * 0.6
        );
        grd.addColorStop(0, '#1a1208');
        grd.addColorStop(1, '#0a0604');
        this.ctx.fillStyle = grd;
        this.ctx.fillRect(0, 0, this.width, this.height);

        this.ctx.fillStyle = 'rgba(80,60,30,0.08)';
        for (let x = 0; x < this.width; x += 40) {
            this.ctx.fillRect(x, 0, 1, this.height);
        }
        for (let y = 0; y < this.height; y += 40) {
            this.ctx.fillRect(0, y, this.width, 1);
        }
    }

    drawCrucible(state) {
        const cx = this.width * 0.5;
        const topY = this.height * 0.03;
        const botY = this.height * 0.14;
        const topW = 60;
        const botW = 45;
        const ctx = this.ctx;

        const grd = ctx.createLinearGradient(cx - topW, 0, cx + topW, 0);
        grd.addColorStop(0, '#4a3a20');
        grd.addColorStop(0.3, '#6a5a30');
        grd.addColorStop(0.7, '#6a5a30');
        grd.addColorStop(1, '#4a3a20');

        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(cx - topW, topY);
        ctx.lineTo(cx + topW, topY);
        ctx.lineTo(cx + botW, botY);
        ctx.lineTo(cx - botW, botY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#8a7a40';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (state.phase === 'idle' || state.phase === 'pouring') {
            const tinGrd = ctx.createLinearGradient(0, topY, 0, botY);
            tinGrd.addColorStop(0, ColorUtils.getTinColor(state.temperature, 0));
            tinGrd.addColorStop(1, ColorUtils.lerpColor('#ddaa30', '#aa7720', 0.5));
            ctx.fillStyle = tinGrd;
            const inset = 5;
            ctx.beginPath();
            ctx.moveTo(cx - topW + inset, topY + 3);
            ctx.lineTo(cx + topW - inset, topY + 3);
            ctx.lineTo(cx + botW - 2, botY - 2);
            ctx.lineTo(cx - botW + 2, botY - 2);
            ctx.closePath();
            ctx.fill();
        }

        if (state.temperature > 232) {
            const intensity = Math.min(1, (state.temperature - 232) / 150);
            ctx.fillStyle = `rgba(255,180,60,${0.1 * intensity})`;
            ctx.beginPath();
            ctx.ellipse(cx, topY, topW + 20, 15, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    drawPourStream(state, mold) {
        if (state.phase !== 'pouring') return;

        const ctx = this.ctx;
        const cx = this.width * 0.5;
        const crucibleBot = this.height * 0.14;
        const moldTopY = mold.outer.reduce((min, [, y]) => Math.min(min, y), 1) * this.height;
        const targetY = moldTopY + 5;

        const fillTopRatio = 1 - state.fillLevel;
        const moldInner = mold.inner;
        const topInnerY = moldInner.reduce((min, [, y]) => Math.min(min, y), 1) * this.height;
        const botInnerY = moldInner.reduce((max, [, y]) => Math.max(max, y), 1) * this.height;
        const currentLiquidY = topInnerY + (botInnerY - topInnerY) * fillTopRatio;

        const streamWidth = 6 + Math.sin(state.time * 8) * 1.5;
        const grd = ctx.createLinearGradient(0, crucibleBot, 0, currentLiquidY);
        grd.addColorStop(0, '#ffcc44');
        grd.addColorStop(1, '#ddaa30');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(cx - streamWidth / 2, crucibleBot);
        ctx.lineTo(cx + streamWidth / 2, crucibleBot);
        ctx.lineTo(cx + streamWidth / 3, currentLiquidY);
        ctx.lineTo(cx - streamWidth / 3, currentLiquidY);
        ctx.closePath();
        ctx.fill();

        ctx.shadowColor = '#ffaa20';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
    }

    drawMold(moldType) {
        const mold = MoldDefinitions[moldType];
        const ctx = this.ctx;
        const outer = this._toCanvasCoord(mold.outer);
        const inner = this._toCanvasCoord(mold.inner);

        const moldGrd = ctx.createLinearGradient(0, 0, this.width, 0);
        moldGrd.addColorStop(0, '#5a4a2a');
        moldGrd.addColorStop(0.5, '#7a6a3a');
        moldGrd.addColorStop(1, '#5a4a2a');
        ctx.fillStyle = moldGrd;
        this._drawPath(ctx, outer, true);
        ctx.fill();

        ctx.strokeStyle = '#3a2a10';
        ctx.lineWidth = 2;
        this._drawPath(ctx, outer, true);
        ctx.stroke();

        ctx.fillStyle = '#1a1008';
        this._drawPath(ctx, inner, true);
        ctx.fill();

        const textureGrd = ctx.createLinearGradient(0, 0, 0, this.height);
        textureGrd.addColorStop(0, 'rgba(100,80,40,0.15)');
        textureGrd.addColorStop(0.5, 'rgba(60,40,20,0.05)');
        textureGrd.addColorStop(1, 'rgba(100,80,40,0.1)');
        ctx.fillStyle = textureGrd;
        this._drawPath(ctx, outer, true);
        ctx.fill();

        if (mold.legs) this._drawLegs(mold);
        if (mold.handles) this._drawHandles(mold);

        ctx.strokeStyle = '#4a3a18';
        ctx.lineWidth = 1;
        for (let i = 0; i < 6; i++) {
            const y = this.height * (0.2 + i * 0.1);
            ctx.globalAlpha = 0.15;
            ctx.beginPath();
            const x1 = outer.reduce((min, [px]) => Math.min(min, px), 9999);
            const x2 = outer.reduce((max, [px]) => Math.max(max, px), 0);
            ctx.moveTo(x1 + 5, y);
            ctx.lineTo(x2 - 5, y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    drawTinFill(state, results, moldType) {
        if (state.fillLevel <= 0) return;
        const ctx = this.ctx;
        const mold = MoldDefinitions[moldType];
        const inner = this._toCanvasCoord(mold.inner);

        const topY = inner.reduce((min, [, y]) => Math.min(min, y), Infinity);
        const botY = inner.reduce((max, [, y]) => Math.max(max, y), -Infinity);
        const fillTopY = botY - (botY - topY) * state.fillLevel;

        ctx.save();
        this._drawPath(ctx, inner, true);
        ctx.clip();

        const solidifyPct = state.solidifyLevel;
        const tinColor = ColorUtils.getTinColor(state.currentTemp, solidifyPct);

        const fillGrd = ctx.createLinearGradient(0, fillTopY, 0, botY);
        if (solidifyPct < 0.5) {
            fillGrd.addColorStop(0, ColorUtils.getTinColor(state.currentTemp, solidifyPct));
            fillGrd.addColorStop(0.3, ColorUtils.getTinColor(state.currentTemp * 0.95, solidifyPct * 0.8));
            fillGrd.addColorStop(1, ColorUtils.getTinColor(state.currentTemp * 0.9, solidifyPct * 1.2));
        } else {
            fillGrd.addColorStop(0, ColorUtils.lerpColor('#c0c0d0', '#d8d8e8', solidifyPct));
            fillGrd.addColorStop(1, ColorUtils.lerpColor('#a8a8b8', '#c8c8d8', solidifyPct));
        }

        ctx.fillStyle = fillGrd;
        ctx.fillRect(0, fillTopY, this.width, botY - fillTopY);

        if (state.currentTemp > 232 && state.fillLevel > 0.05) {
            ctx.fillStyle = `rgba(255,200,80,${0.15 * Math.sin(state.time * 4)})`;
            ctx.fillRect(0, fillTopY, this.width, 4);
        }

        if (solidifyPct >= 0.3 && results) {
            this.particleSystem.generateGrainTexture(
                inner, topY, botY, fillTopY, 
                results.grainSize || 3, solidifyPct
            );
        }

        if (solidifyPct >= 0.8 && results) {
            const glossLevel = results.gloss ? results.gloss / 100 : 0.5;
            ctx.fillStyle = `rgba(255,255,255,${0.05 + glossLevel * 0.08})`;
            ctx.fillRect(0, fillTopY, this.width, (botY - fillTopY) * 0.3);
        }

        ctx.restore();
    }

    drawShrinkageEffect(results, moldType) {
        if (!results || results.shrinkage === undefined) return;
        const mold = MoldDefinitions[moldType];
        const inner = this._toCanvasCoord(mold.inner);
        const topY = inner.reduce((min, [, y]) => Math.min(min, y), Infinity);
        const cx = this.width * 0.5;
        const ctx = this.ctx;

        const shrinkPx = results.shrinkage * 500;
        ctx.strokeStyle = 'rgba(200,100,50,0.4)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx - shrinkPx, topY + 3);
        ctx.lineTo(cx + shrinkPx, topY + 3);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    drawInfoOverlay(state, results) {
        const ctx = this.ctx;
        
        ctx.fillStyle = 'rgba(26,16,8,0.8)';
        ctx.fillRect(10, this.height - 60, 220, 50);
        ctx.strokeStyle = '#5a4020';
        ctx.lineWidth = 1;
        ctx.strokeRect(10, this.height - 60, 220, 50);

        ctx.font = '12px SimSun, serif';
        ctx.fillStyle = '#c0a070';
        ctx.fillText(`当前温度: ${state.currentTemp.toFixed(1)}°C`, 18, this.height - 40);
        ctx.fillText(`浇注量: ${(state.fillLevel * 100).toFixed(1)}%  凝固: ${(state.solidifyLevel * 100).toFixed(1)}%`, 18, this.height - 20);

        if (state.phase === 'cooling' || state.phase === 'done') {
            ctx.fillStyle = 'rgba(26,16,8,0.8)';
            ctx.fillRect(this.width - 230, this.height - 60, 220, 50);
            ctx.strokeStyle = '#5a4020';
            ctx.strokeRect(this.width - 230, this.height - 60, 220, 50);
            ctx.fillStyle = '#c0a070';
            const phase = state.currentTemp > 232 ? '液态' : state.currentTemp > 202 ? '凝固中' : '固态';
            ctx.fillText(`相态: ${phase}`, this.width - 222, this.height - 40);
            if (results) {
                ctx.fillText(`冷却时间: ${results.solidificationTime ? results.solidificationTime.toFixed(1) : '--'}s`, this.width - 222, this.height - 20);
            }
        }
    }

    _toCanvasCoord(pts) {
        return pts.map(([px, py]) => [px * this.width, py * this.height]);
    }

    _drawPath(ctx, pts, close) {
        if (pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(pts[i][0], pts[i][1]);
        }
        if (close) ctx.closePath();
    }

    _drawLegs(mold) {
        const cx = this.width * 0.5;
        const botY = mold.outer.reduce((max, [, y]) => Math.max(max, y), 0) * this.height;
        const legH = 40;
        const positions = [cx - 80, cx, cx + 80];
        const ctx = this.ctx;

        positions.forEach(lx => {
            ctx.fillStyle = '#5a4a2a';
            ctx.beginPath();
            ctx.moveTo(lx - 6, botY);
            ctx.lineTo(lx + 6, botY);
            ctx.lineTo(lx + 4, botY + legH);
            ctx.lineTo(lx - 4, botY + legH);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#3a2a10';
            ctx.lineWidth = 1;
            ctx.stroke();
        });
    }

    _drawHandles(mold) {
        const cx = this.width * 0.5;
        const outer = this._toCanvasCoord(mold.outer);
        const midY = (outer[0][1] + outer[1][1]) / 2;
        const ctx = this.ctx;

        ctx.strokeStyle = '#6a5a30';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';

        [-1, 1].forEach(side => {
            const hx = cx + side * (this.width * 0.28);
            ctx.beginPath();
            ctx.moveTo(cx + side * (this.width * 0.25), midY - 10);
            ctx.quadraticCurveTo(hx, midY + 20, cx + side * (this.width * 0.24), midY + 40);
            ctx.stroke();
        });
        ctx.lineCap = 'butt';
    }
}

window.CanvasRenderer = CanvasRenderer;

})();
