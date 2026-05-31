const db = require('../models/database');
const logger = require('../middleware/logger');

class GlossAnalysisService {
    analyzeSnapshot(snapshotId, snapshotData) {
        logger.info(`开始分析快照 #${snapshotId} 的光泽特性`);
        
        const { cooling_gloss_map, grain_size, gloss_score, roughness, oxide_thickness, cooling_rate, reflectivity } = snapshotData;
        
        let coolingGlossMap = [];
        try {
            coolingGlossMap = JSON.parse(cooling_gloss_map || '[]');
        } catch (e) {
            logger.warn(`冷却光泽映射解析失败: ${e.message}`);
        }
        
        const validGlossPoints = coolingGlossMap.filter(p => p.gloss !== null);
        const glossValues = validGlossPoints.map(p => p.gloss);
        
        const analysis = {
            snapshot_id: snapshotId,
            cooling_rate: cooling_rate || null,
            grain_size: grain_size || null,
            gloss_final: gloss_score || null,
            gloss_max: glossValues.length > 0 ? Math.max(...glossValues) : null,
            gloss_min: glossValues.length > 0 ? Math.min(...glossValues) : null,
            gloss_mean: glossValues.length > 0 ? this._round(glossValues.reduce((a, b) => a + b, 0) / glossValues.length) : null,
            reflectivity_final: reflectivity || null,
            roughness: roughness || null,
            oxide_thickness: oxide_thickness || null,
            quality_rating: this._calculateQualityRating(gloss_score, grain_size, roughness),
            analysis_notes: this._generateAnalysisNotes(cooling_rate, grain_size, gloss_score, validGlossPoints),
            cooling_gloss_correlation: this._calculateCorrelation(validGlossPoints)
        };
        
        return this._saveAnalysis(analysis);
    }

    _saveAnalysis(analysis) {
        function toNull(val) {
            return val === undefined ? null : val;
        }

        const stmt = db.prepare(`
            INSERT INTO gloss_analysis (
                snapshot_id, cooling_rate, grain_size, gloss_final, gloss_max, gloss_min,
                gloss_mean, reflectivity_final, roughness, oxide_thickness,
                quality_rating, analysis_notes, cooling_gloss_correlation
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        
        stmt.run([
            toNull(analysis.snapshot_id),
            toNull(analysis.cooling_rate),
            toNull(analysis.grain_size),
            toNull(analysis.gloss_final),
            toNull(analysis.gloss_max),
            toNull(analysis.gloss_min),
            toNull(analysis.gloss_mean),
            toNull(analysis.reflectivity_final),
            toNull(analysis.roughness),
            toNull(analysis.oxide_thickness),
            toNull(analysis.quality_rating),
            JSON.stringify(analysis.analysis_notes),
            JSON.stringify(analysis.cooling_gloss_correlation)
        ]);
        stmt.free();
        db.save();
        
        const id = db.getLastInsertId('gloss_analysis');
        logger.info(`光泽分析完成，ID: ${id}`);
        
        return this.getAnalysis(id);
    }

    getAnalysis(id) {
        const row = db.queryOne('SELECT * FROM gloss_analysis WHERE id = ?', [id]);
        return this._parseAnalysisRow(row);
    }

    getAnalysisBySnapshot(snapshotId) {
        const row = db.queryOne('SELECT * FROM gloss_analysis WHERE snapshot_id = ? ORDER BY created_at DESC LIMIT 1', [snapshotId]);
        return this._parseAnalysisRow(row);
    }

    _parseAnalysisRow(row) {
        if (!row) return null;
        try {
            row.analysis_notes = JSON.parse(row.analysis_notes || '[]');
        } catch (e) {
            row.analysis_notes = [];
        }
        try {
            row.cooling_gloss_correlation = JSON.parse(row.cooling_gloss_correlation || '{}');
        } catch (e) {
            row.cooling_gloss_correlation = {};
        }
        return row;
    }

    listAnalyses(options = {}) {
        const { limit = 50, offset = 0, minGloss = null, maxGloss = null, qualityRating = null } = options;
        
        let sql = 'SELECT * FROM gloss_analysis WHERE 1=1';
        const params = [];
        
        if (minGloss !== null) {
            sql += ' AND gloss_final >= ?';
            params.push(minGloss);
        }
        if (maxGloss !== null) {
            sql += ' AND gloss_final <= ?';
            params.push(maxGloss);
        }
        if (qualityRating !== null) {
            sql += ' AND quality_rating = ?';
            params.push(qualityRating);
        }
        
        sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);
        
        const rows = db.query(sql, params);
        return rows.map(row => this._parseAnalysisRow(row));
    }

    getGlossStatistics() {
        const result = db.queryOne(`
            SELECT 
                COUNT(*) as total_analyses,
                AVG(gloss_final) as avg_gloss,
                AVG(grain_size) as avg_grain_size,
                AVG(cooling_rate) as avg_cooling_rate,
                MIN(gloss_final) as min_gloss,
                MAX(gloss_final) as max_gloss,
                AVG(roughness) as avg_roughness
            FROM gloss_analysis
        `);
        
        const ratingCounts = db.query(`
            SELECT quality_rating, COUNT(*) as count 
            FROM gloss_analysis 
            GROUP BY quality_rating
        `);
        
        return {
            ...result,
            ratingDistribution: ratingCounts
        };
    }

    getGlossCurveData(snapshotId) {
        const snapshot = db.queryOne('SELECT cooling_gloss_map, cooling_curve_data FROM casting_snapshots WHERE id = ?', [snapshotId]);
        if (!snapshot) return null;
        
        let coolingGlossMap = [];
        let coolingCurve = [];
        
        try { coolingGlossMap = JSON.parse(snapshot.cooling_gloss_map || '[]'); } catch(e) {}
        try { coolingCurve = JSON.parse(snapshot.cooling_curve_data || '[]'); } catch(e) {}
        
        return {
            snapshotId,
            coolingGlossMap: coolingGlossMap.filter(p => p.gloss !== null),
            coolingCurve
        };
    }

    generateGlossReport(analysisId) {
        const analysis = this.getAnalysis(analysisId);
        if (!analysis) return null;
        
        const snapshot = db.queryOne(`
            SELECT cs.*, pp.name as param_name, pp.temperature, pp.cooling_rate, pp.mold_type
            FROM casting_snapshots cs
            LEFT JOIN process_params pp ON cs.param_id = pp.id
            WHERE cs.id = ?
        `, [analysis.snapshot_id]);
        
        return {
            analysis,
            snapshot,
            qualityAssessment: this._assessQuality(analysis),
            recommendations: this._generateRecommendations(analysis, snapshot)
        };
    }

    compareAnalyses(analysisIds) {
        const analyses = analysisIds.map(id => this.getAnalysis(id)).filter(Boolean);
        if (analyses.length < 2) {
            throw new Error('至少需要2个分析结果进行对比');
        }
        
        const comparison = {
            count: analyses.length,
            parameters: ['gloss_final', 'grain_size', 'cooling_rate', 'roughness', 'reflectivity_final'],
            analyses: analyses.map(a => ({
                id: a.id,
                snapshot_id: a.snapshot_id,
                gloss_final: a.gloss_final,
                grain_size: a.grain_size,
                cooling_rate: a.cooling_rate,
                roughness: a.roughness,
                reflectivity_final: a.reflectivity_final,
                quality_rating: a.quality_rating
            }))
        };
        
        comparison.parameters.forEach(param => {
            const values = analyses.map(a => a[param]).filter(v => v !== null);
            if (values.length > 0) {
                comparison[param + '_min'] = Math.min(...values);
                comparison[param + '_max'] = Math.max(...values);
                comparison[param + '_avg'] = this._round(values.reduce((a, b) => a + b, 0) / values.length);
            }
        });
        
        return comparison;
    }

    _calculateQualityRating(gloss, grainSize, roughness) {
        if (gloss === null || grainSize === null) return '未知';
        
        let score = 0;
        if (gloss >= 70) score += 3;
        else if (gloss >= 50) score += 2;
        else if (gloss >= 30) score += 1;
        
        if (grainSize <= 5) score += 3;
        else if (grainSize <= 10) score += 2;
        else if (grainSize <= 15) score += 1;
        
        if (roughness !== null && roughness <= 3) score += 2;
        else if (roughness !== null && roughness <= 5) score += 1;
        
        if (score >= 7) return '优秀';
        if (score >= 5) return '良好';
        if (score >= 3) return '一般';
        return '较差';
    }

    generateGlossCurve(coolingRate, temperature, moldType) {
        const TIN_MELTING = 232;
        const solidusTemp = TIN_MELTING - 5;
        const steps = 30;
        const totalTime = (temperature - solidusTemp) / coolingRate;
        const curve = [];
        
        for (let i = 0; i <= steps; i++) {
            const time = (totalTime / steps) * i;
            const temp = Math.max(solidusTemp, temperature - coolingRate * time);
            const liquidFrac = temp > TIN_MELTING ? 1.0
                : temp > solidusTemp ? (temp - solidusTemp) / (TIN_MELTING - solidusTemp)
                : 0;
            const solidFrac = 1 - liquidFrac;
            
            let gloss = null;
            let grainSize = null;
            
            if (solidFrac >= 0.1) {
                const baseGrain = 8;
                const coolingFactor = Math.pow(coolingRate / 5, 0.4);
                const superHeatFactor = 1 + (temperature - TIN_MELTING) / 500;
                grainSize = Math.max(1, baseGrain / coolingFactor * superHeatFactor);
                
                const grainGloss = 30 + ((grainSize - 1) / 10) * 60;
                let tempMod = 0;
                if (temp > TIN_MELTING + 180) {
                    tempMod = -(temp - TIN_MELTING - 180) * 0.2;
                } else if (temp < TIN_MELTING + 25) {
                    tempMod = -(TIN_MELTING + 25 - temp) * 0.8;
                }
                const solidFracPenalty = (1 - solidFrac) * -20;
                const mushyPenalty = solidFrac < 0.3 ? -30 : 0;
                gloss = Math.max(5, Math.min(100, grainGloss + tempMod + solidFracPenalty + mushyPenalty));
            }
            
            curve.push({
                time: Math.round(time * 10) / 10,
                temp: Math.round(temp * 10) / 10,
                solidFrac: Math.round(solidFrac * 1000) / 1000,
                gloss: gloss !== null ? Math.round(gloss * 10) / 10 : null,
                grainSize: grainSize !== null ? Math.round(grainSize * 100) / 100 : null
            });
        }
        
        return {
            coolingRate,
            temperature,
            moldType,
            totalTime: Math.round(totalTime * 10) / 10,
            curve
        };
    }

    _generateAnalysisNotes(coolingRate, grainSize, gloss, glossPoints) {
        const notes = [];
        
        if (coolingRate !== null) {
            if (coolingRate < 5) notes.push('慢冷工艺，晶粒生长充分');
            else if (coolingRate > 15) notes.push('快冷工艺，晶粒细化明显');
            else notes.push('中等冷却速率，晶粒大小适中');
        }
        
        if (grainSize !== null) {
            if (grainSize > 10) notes.push(`粗晶组织（${grainSize.toFixed(1)}），有利于韧性`);
            else if (grainSize < 5) notes.push(`细晶组织（${grainSize.toFixed(1)}），有利于表面质量`);
        }
        
        if (gloss !== null) {
            if (gloss >= 70) notes.push(`高光泽表面（${gloss.toFixed(1)}），达到古代精铸水平`);
            else if (gloss < 30) notes.push(`低光泽表面（${gloss.toFixed(1)}），可能需要表面打磨`);
        }
        
        if (glossPoints.length > 5) {
            const firstGloss = glossPoints[0]?.gloss;
            const lastGloss = glossPoints[glossPoints.length - 1]?.gloss;
            if (firstGloss && lastGloss && firstGloss > lastGloss) {
                notes.push(`凝固过程中光泽从 ${firstGloss.toFixed(1)} 降至 ${lastGloss.toFixed(1)}，符合细晶暗化规律`);
            }
        }
        
        return notes.join('；') || '常规铸造工艺';
    }

    _calculateCorrelation(glossPoints) {
        if (glossPoints.length < 3) return null;
        
        const temps = glossPoints.map(p => p.temp);
        const glosses = glossPoints.map(p => p.gloss);
        
        const n = temps.length;
        const meanT = temps.reduce((a, b) => a + b, 0) / n;
        const meanG = glosses.reduce((a, b) => a + b, 0) / n;
        
        let numerator = 0;
        let denT = 0;
        let denG = 0;
        
        for (let i = 0; i < n; i++) {
            const dT = temps[i] - meanT;
            const dG = glosses[i] - meanG;
            numerator += dT * dG;
            denT += dT * dT;
            denG += dG * dG;
        }
        
        if (denT === 0 || denG === 0) return null;
        return this._round(numerator / Math.sqrt(denT * denG));
    }

    _assessQuality(analysis) {
        const ratingMap = {
            excellent: { label: '优秀', description: '达到古代王室专用器的品质标准，可用于复刻国宝级文物' },
            good: { label: '良好', description: '达到古代官营作坊的品质标准，可用于复刻高等级文物' },
            fair: { label: '一般', description: '达到古代民间作坊的品质标准，可用于复刻普通日用品' },
            poor: { label: '较差', description: '需要优化工艺参数，建议调整冷却速率或浇铸温度' }
        };
        return ratingMap[analysis.quality_rating] || { label: '未知', description: '无法评估' };
    }

    _generateRecommendations(analysis, snapshot) {
        const recommendations = [];
        const coolingRate = snapshot?.cooling_rate;
        const temperature = snapshot?.temperature;
        const gloss = analysis.gloss_final;
        const grainSize = analysis.grain_size;
        
        if (gloss !== null && gloss < 50) {
            if (coolingRate !== null && coolingRate > 10) {
                recommendations.push(`当前冷却速率 ${coolingRate}°C/s 过快，建议降低至 5-8°C/s 以提升光泽`);
            }
            if (grainSize !== null && grainSize < 7) {
                recommendations.push(`当前晶粒度 ${grainSize.toFixed(1)} 过细，可提高浇铸温度 10-20°C 获得更大晶粒`);
            }
        }
        
        if (grainSize !== null && grainSize > 12) {
            recommendations.push(`当前晶粒度 ${grainSize.toFixed(1)} 过大，可加快冷却速率以细化晶粒`);
        }
        
        if (analysis.roughness !== null && analysis.roughness > 4) {
            recommendations.push(`表面粗糙度 ${analysis.roughness.toFixed(2)} 较高，建议凝固后进行打磨抛光处理`);
        }
        
        if (temperature !== null && temperature < 260) {
            recommendations.push(`浇铸温度 ${temperature}°C 偏低，可能导致充型不足，建议提高至 280-300°C`);
        }
        
        if (recommendations.length === 0) {
            recommendations.push('当前工艺参数搭配合理，铸件品质良好');
        }
        
        return recommendations;
    }

    _round(value, decimals = 2) {
        const factor = Math.pow(10, decimals);
        return Math.round(value * factor) / factor;
    }
}

module.exports = new GlossAnalysisService();
