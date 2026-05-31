(function() {
const { ColorUtils, MathUtils } = window;

class ChartRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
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

    drawCoolingCurve(coolingData, currentElapsed = 0) {
        this.clear();
        if (!coolingData || coolingData.length === 0) {
            this._drawEmpty('暂无数据');
            return;
        }

        const padding = { top: 25, right: 15, bottom: 30, left: 45 };
        const chartW = this.width - padding.left - padding.right;
        const chartH = this.height - padding.top - padding.bottom;

        const maxTime = Math.max(...coolingData.map(d => d.time), currentElapsed, 1);
        const minTemp = Math.min(...coolingData.map(d => d.temp), 200);
        const maxTemp = Math.max(...coolingData.map(d => d.temp), 500);

        this._drawGrid(padding, chartW, chartH,
            0, maxTime,
            minTemp, maxTemp,
            '时间 (s)', '温度 (°C)'
        );

        this.ctx.beginPath();
        this.ctx.strokeStyle = '#e0a060';
        this.ctx.lineWidth = 2;
        coolingData.forEach((d, i) => {
            const x = padding.left + (d.time / maxTime) * chartW;
            const y = padding.top + (1 - (d.temp - minTemp) / (maxTemp - minTemp)) * chartH;
            if (i === 0) this.ctx.moveTo(x, y);
            else this.ctx.lineTo(x, y);
        });
        this.ctx.stroke();

        this.ctx.beginPath();
        this.ctx.strokeStyle = 'rgba(224,160,96,0.3)';
        this.ctx.lineWidth = 1;
        this.ctx.setLineDash([4, 4]);
        const solidusY = padding.top + (1 - (227 - minTemp) / (maxTemp - minTemp)) * chartH;
        this.ctx.moveTo(padding.left, solidusY);
        this.ctx.lineTo(padding.left + chartW, solidusY);
        this.ctx.stroke();
        this.ctx.setLineDash([]);

        if (currentElapsed > 0) {
            const currX = padding.left + Math.min(1, currentElapsed / maxTime) * chartW;
            this.ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            this.ctx.lineWidth = 1;
            this.ctx.setLineDash([3, 3]);
            this.ctx.beginPath();
            this.ctx.moveTo(currX, padding.top);
            this.ctx.lineTo(currX, padding.top + chartH);
            this.ctx.stroke();
            this.ctx.setLineDash([]);
        }

        this.ctx.fillStyle = '#c0a070';
        this.ctx.font = '10px SimSun, serif';
        this.ctx.fillText('—— 冷却曲线', padding.left + 60, padding.top + 10);
        this.ctx.fillStyle = 'rgba(224,160,96,0.6)';
        this.ctx.fillText('—— 固相线 (227°C)', padding.left + 140, padding.top + 10);
    }

    drawGlossCurve(glossData, currentElapsed = 0, currentGloss = null) {
        this.clear();
        if (!glossData || glossData.length === 0) {
            this._drawEmpty('暂无数据');
            return;
        }

        const padding = { top: 25, right: 15, bottom: 30, left: 45 };
        const chartW = this.width - padding.left - padding.right;
        const chartH = this.height - padding.top - padding.bottom;

        const maxTime = Math.max(...glossData.map(d => d.time), currentElapsed, 1);
        const maxGloss = 100;
        const minGloss = 0;

        this._drawGrid(padding, chartW, chartH,
            0, maxTime,
            minGloss, maxGloss,
            '时间 (s)', '光泽度'
        );

        const validData = glossData.filter(d => d.gloss !== null);
        if (validData.length > 0) {
            this.ctx.beginPath();
            this.ctx.strokeStyle = '#e0c060';
            this.ctx.lineWidth = 2;
            validData.forEach((d, i) => {
                const x = padding.left + (d.time / maxTime) * chartW;
                const y = padding.top + (1 - (d.gloss - minGloss) / (maxGloss - minGloss)) * chartH;
                if (i === 0) this.ctx.moveTo(x, y);
                else this.ctx.lineTo(x, y);
            });
            this.ctx.stroke();

            validData.forEach(d => {
                const x = padding.left + (d.time / maxTime) * chartW;
                const y = padding.top + (1 - (d.gloss - minGloss) / (maxGloss - minGloss)) * chartH;
                this.ctx.fillStyle = ColorUtils.getGlossColor(d.gloss);
                this.ctx.beginPath();
                this.ctx.arc(x, y, 2.5, 0, Math.PI * 2);
                this.ctx.fill();
            });
        }

        if (currentElapsed > 0 && currentGloss !== null) {
            const currX = padding.left + Math.min(1, currentElapsed / maxTime) * chartW;
            const currY = padding.top + (1 - (currentGloss - minGloss) / (maxGloss - minGloss)) * chartH;

            this.ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            this.ctx.lineWidth = 1;
            this.ctx.setLineDash([3, 3]);
            this.ctx.beginPath();
            this.ctx.moveTo(currX, padding.top);
            this.ctx.lineTo(currX, padding.top + chartH);
            this.ctx.moveTo(padding.left, currY);
            this.ctx.lineTo(padding.left + chartW, currY);
            this.ctx.stroke();
            this.ctx.setLineDash([]);

            this.ctx.fillStyle = ColorUtils.getGlossColor(currentGloss);
            this.ctx.beginPath();
            this.ctx.arc(currX, currY, 5, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.strokeStyle = '#fff';
            this.ctx.lineWidth = 1.5;
            this.ctx.stroke();

            this.ctx.fillStyle = '#fff';
            this.ctx.font = '11px SimSun, serif';
            this.ctx.fillText(`光泽: ${currentGloss.toFixed(1)}`, currX + 10, currY - 5);
        }

        this.ctx.fillStyle = '#e0c060';
        this.ctx.font = '10px SimSun, serif';
        this.ctx.fillText('—— 光泽演化曲线', padding.left + 60, padding.top + 10);
    }

    drawGlossTempMap(glossData) {
        this.clear();
        if (!glossData || glossData.length === 0) {
            this._drawEmpty('暂无数据');
            return;
        }

        const padding = { top: 25, right: 15, bottom: 30, left: 45 };
        const chartW = this.width - padding.left - padding.right;
        const chartH = this.height - padding.top - padding.bottom;

        const validData = glossData.filter(d => d.gloss !== null && d.temp !== null);
        if (validData.length === 0) {
            this._drawEmpty('无有效数据');
            return;
        }

        const maxTemp = Math.max(...validData.map(d => d.temp), 500);
        const minTemp = Math.min(...validData.map(d => d.temp), 200);
        const maxGloss = 100;
        const minGloss = 0;

        this._drawGrid(padding, chartW, chartH,
            minTemp, maxTemp,
            minGloss, maxGloss,
            '温度 (°C)', '光泽度'
        );

        validData.forEach(d => {
            const x = padding.left + ((d.temp - minTemp) / (maxTemp - minTemp)) * chartW;
            const y = padding.top + (1 - (d.gloss - minGloss) / (maxGloss - minGloss)) * chartH;
            this.ctx.fillStyle = ColorUtils.getGlossColor(d.gloss);
            this.ctx.beginPath();
            this.ctx.arc(x, y, 3 + d.solidFrac * 2, 0, Math.PI * 2);
            this.ctx.fill();
        });

        this.ctx.fillStyle = '#c0a070';
        this.ctx.font = '10px SimSun, serif';
        this.ctx.fillText('温度-光泽映射图', padding.left + 60, padding.top + 10);
        this.ctx.fillStyle = 'rgba(192,160,112,0.7)';
        this.ctx.fillText('(点大小表示固相率)', padding.left + 170, padding.top + 10);
    }

    drawGloss3DSurface(glossData, coolingRate) {
        this.clear();
        if (!glossData || glossData.length === 0) {
            this._drawEmpty('暂无数据');
            return;
        }

        const padding = { top: 25, right: 15, bottom: 40, left: 55 };
        const chartW = this.width - padding.left - padding.right;
        const chartH = this.height - padding.top - padding.bottom;
        const ctx = this.ctx;

        const validData = glossData.filter(d => d.gloss !== null && d.temp !== null);
        if (validData.length === 0) {
            this._drawEmpty('无有效数据');
            return;
        }

        const gridStep = 5;
        const tempRange = [200, 500];
        const rateRange = [1, 25];
        const tempStep = (tempRange[1] - tempRange[0]) / gridStep;
        const rateStep = (rateRange[1] - rateRange[0]) / gridStep;

        ctx.fillStyle = 'rgba(20,15,10,0.6)';
        ctx.fillRect(padding.left, padding.top, chartW, chartH);

        for (let i = 0; i <= gridStep; i++) {
            const x = padding.left + (i / gridStep) * chartW;
            const y = padding.top + (i / gridStep) * chartH;
            ctx.strokeStyle = 'rgba(80,60,40,0.3)';
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(x, padding.top);
            ctx.lineTo(x, padding.top + chartH);
            ctx.moveTo(padding.left, y);
            ctx.lineTo(padding.left + chartW, y);
            ctx.stroke();
        }

        const maxTime = Math.max(...validData.map(d => d.time), 1);
        validData.forEach(d => {
            const isoX = ((d.temp - tempRange[0]) / (tempRange[1] - tempRange[0])) * 0.5;
            const isoY = 0.5 + ((coolingRate - rateRange[0]) / (rateRange[1] - rateRange[0])) * 0.5;
            const isoZ = d.gloss / 100;
            const x = padding.left + (isoX * chartW + (1 - isoY) * chartW * 0.3);
            const y = padding.top + chartH - (isoY * chartH * 0.5 + isoZ * chartH * 0.5);

            ctx.fillStyle = ColorUtils.getGlossColor(d.gloss);
            ctx.globalAlpha = 0.6 + d.time / maxTime * 0.4;
            ctx.beginPath();
            ctx.arc(x, y, 3 + d.solidFrac * 3, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;

        const currentPoint = [...validData].reverse().find(d => d.gloss !== null);
        if (currentPoint) {
            const isoX = ((currentPoint.temp - tempRange[0]) / (tempRange[1] - tempRange[0])) * 0.5;
            const isoY = 0.5 + ((coolingRate - rateRange[0]) / (rateRange[1] - rateRange[0])) * 0.5;
            const isoZ = currentPoint.gloss / 100;
            const x = padding.left + (isoX * chartW + (1 - isoY) * chartW * 0.3);
            const y = padding.top + chartH - (isoY * chartH * 0.5 + isoZ * chartH * 0.5);
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = '11px SimSun, serif';
            ctx.fillText(`G=${currentPoint.gloss.toFixed(0)}`, x + 12, y - 5);
        }

        ctx.fillStyle = '#c0a070';
        ctx.font = '10px SimSun, serif';
        ctx.fillText('等温面-冷却速率-光泽度投影图', padding.left + 60, padding.top + 10);

        ctx.fillStyle = 'rgba(192,160,112,0.8)';
        ctx.font = '9px SimSun, serif';
        ctx.fillText('温度轴 →', padding.left + chartW * 0.3, padding.top + chartH - 5);
        ctx.fillText('↑ 光泽', padding.left + 5, padding.top + chartH * 0.5);
        ctx.fillText(`冷却速率: ${coolingRate.toFixed(1)}°C/s`, padding.left + chartW - 100, padding.top + chartH - 5);
    }

    drawGrainSizeCurve(grainData, currentElapsed = 0) {
        this.clear();
        if (!grainData || grainData.length === 0) {
            this._drawEmpty('暂无数据');
            return;
        }

        const padding = { top: 25, right: 15, bottom: 30, left: 45 };
        const chartW = this.width - padding.left - padding.right;
        const chartH = this.height - padding.top - padding.bottom;

        const maxTime = Math.max(...grainData.map(d => d.time), currentElapsed, 1);
        const validData = grainData.filter(d => d.grainSize !== null);
        const maxGrain = Math.max(...validData.map(d => d.grainSize), 10);
        const minGrain = Math.min(...validData.map(d => d.grainSize), 0.5);

        this._drawGrid(padding, chartW, chartH,
            0, maxTime,
            minGrain, maxGrain,
            '时间 (s)', '晶粒度 (μm)'
        );

        if (validData.length > 0) {
            this.ctx.beginPath();
            this.ctx.strokeStyle = '#a0d0e0';
            this.ctx.lineWidth = 2;
            validData.forEach((d, i) => {
                const x = padding.left + (d.time / maxTime) * chartW;
                const y = padding.top + (1 - (d.grainSize - minGrain) / (maxGrain - minGrain)) * chartH;
                if (i === 0) this.ctx.moveTo(x, y);
                else this.ctx.lineTo(x, y);
            });
            this.ctx.stroke();

            validData.forEach(d => {
                const x = padding.left + (d.time / maxTime) * chartW;
                const y = padding.top + (1 - (d.grainSize - minGrain) / (maxGrain - minGrain)) * chartH;
                this.ctx.fillStyle = d.grainSize > 5 ? '#e0a060' : '#60d0e0';
                this.ctx.beginPath();
                this.ctx.arc(x, y, 2.5, 0, Math.PI * 2);
                this.ctx.fill();
            });
        }

        if (currentElapsed > 0) {
            const currX = padding.left + Math.min(1, currentElapsed / maxTime) * chartW;
            this.ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            this.ctx.lineWidth = 1;
            this.ctx.setLineDash([3, 3]);
            this.ctx.beginPath();
            this.ctx.moveTo(currX, padding.top);
            this.ctx.lineTo(currX, padding.top + chartH);
            this.ctx.stroke();
            this.ctx.setLineDash([]);
        }

        this.ctx.fillStyle = '#a0d0e0';
        this.ctx.font = '10px SimSun, serif';
        this.ctx.fillText('—— 晶粒生长曲线', padding.left + 60, padding.top + 10);
    }

    _drawGrid(padding, chartW, chartH, minX, maxX, minY, maxY, xLabel, yLabel) {
        const ctx = this.ctx;

        ctx.fillStyle = 'rgba(20,15,10,0.7)';
        ctx.fillRect(padding.left, padding.top, chartW, chartH);

        ctx.strokeStyle = 'rgba(80,60,40,0.4)';
        ctx.lineWidth = 0.5;
        for (let i = 0; i <= 5; i++) {
            const x = padding.left + (i / 5) * chartW;
            const y = padding.top + (i / 5) * chartH;
            ctx.beginPath();
            ctx.moveTo(x, padding.top);
            ctx.lineTo(x, padding.top + chartH);
            ctx.moveTo(padding.left, y);
            ctx.lineTo(padding.left + chartW, y);
            ctx.stroke();
        }

        ctx.fillStyle = '#8a7a50';
        ctx.font = '9px SimSun, serif';
        ctx.textAlign = 'center';
        for (let i = 0; i <= 5; i++) {
            const x = padding.left + (i / 5) * chartW;
            const val = minX + (i / 5) * (maxX - minX);
            ctx.fillText(val.toFixed(0), x, padding.top + chartH + 15);
        }

        ctx.textAlign = 'right';
        for (let i = 0; i <= 5; i++) {
            const y = padding.top + (1 - i / 5) * chartH;
            const val = minY + (i / 5) * (maxY - minY);
            ctx.fillText(val.toFixed(1), padding.left - 5, y + 3);
        }

        ctx.fillStyle = '#a09070';
        ctx.font = '10px SimSun, serif';
        ctx.textAlign = 'center';
        ctx.fillText(xLabel, padding.left + chartW / 2, padding.top + chartH + 28);

        ctx.save();
        ctx.translate(12, padding.top + chartH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(yLabel, 0, 0);
        ctx.restore();

        ctx.textAlign = 'left';
        ctx.strokeStyle = '#5a4020';
        ctx.lineWidth = 1;
        ctx.strokeRect(padding.left, padding.top, chartW, chartH);
    }

    _drawEmpty(text) {
        const ctx = this.ctx;
        ctx.fillStyle = 'rgba(20,15,10,0.5)';
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.fillStyle = '#5a4020';
        ctx.font = '14px SimSun, serif';
        ctx.textAlign = 'center';
        ctx.fillText(text, this.width / 2, this.height / 2);
        ctx.textAlign = 'left';
    }
}

window.ChartRenderer = ChartRenderer;

})();
