const db = require('../models/database');
const logger = require('../middleware/logger');

class ArtifactService {
    listArtifacts(options = {}) {
        const { 
            limit = 50, 
            offset = 0, 
            dynasty = null, 
            shape = null,
            minGloss = null,
            maxGloss = null,
            search = null
        } = options;
        
        let sql = 'SELECT * FROM tin_artifacts WHERE 1=1';
        const params = [];
        
        if (dynasty !== null) {
            sql += ' AND dynasty = ?';
            params.push(dynasty);
        }
        if (shape !== null) {
            sql += ' AND shape = ?';
            params.push(shape);
        }
        if (minGloss !== null) {
            sql += ' AND gloss_measured >= ?';
            params.push(minGloss);
        }
        if (maxGloss !== null) {
            sql += ' AND gloss_measured <= ?';
            params.push(maxGloss);
        }
        if (search !== null) {
            sql += ' AND (name LIKE ? OR description LIKE ? OR provenance LIKE ?)';
            const searchTerm = `%${search}%`;
            params.push(searchTerm, searchTerm, searchTerm);
        }
        
        sql += ' ORDER BY dynasty, id LIMIT ? OFFSET ?';
        params.push(limit, offset);
        
        return db.query(sql, params);
    }

    getArtifact(id) {
        return db.queryOne('SELECT * FROM tin_artifacts WHERE id = ?', [id]);
    }

    createArtifact(data) {
        const stmt = db.prepare(`
            INSERT INTO tin_artifacts (
                name, dynasty, period, material, shape, dimensions, weight,
                gloss_measured, grain_size_estimated, provenance, description,
                image_url, historical_significance
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        
        stmt.run([
            data.name, data.dynasty, data.period, data.material,
            data.shape, data.dimensions, data.weight,
            data.gloss_measured, data.grain_size_estimated,
            data.provenance, data.description, data.image_url,
            data.historical_significance
        ]);
        stmt.free();
        db.save();
        
        const id = db.getLastInsertId('tin_artifacts');
        logger.info(`创建古代锡器记录: ${data.name} (ID: ${id})`);
        return this.getArtifact(id);
    }

    updateArtifact(id, data) {
        const artifact = this.getArtifact(id);
        if (!artifact) {
            throw new Error(`古代锡器记录 #${id} 不存在`);
        }
        
        const updates = [];
        const params = [];
        
        const allowedFields = ['name', 'dynasty', 'period', 'material', 'shape', 
            'dimensions', 'weight', 'gloss_measured', 'grain_size_estimated',
            'provenance', 'description', 'image_url', 'historical_significance'];
        
        for (const field of allowedFields) {
            if (data[field] !== undefined) {
                updates.push(`${field} = ?`);
                params.push(data[field]);
            }
        }
        
        if (updates.length === 0) {
            return artifact;
        }
        
        params.push(id);
        db.run(`UPDATE tin_artifacts SET ${updates.join(', ')} WHERE id = ?`, params);
        db.save();
        
        logger.info(`更新古代锡器记录 #${id}`);
        return this.getArtifact(id);
    }

    deleteArtifact(id) {
        const artifact = this.getArtifact(id);
        if (!artifact) {
            throw new Error(`古代锡器记录 #${id} 不存在`);
        }
        
        db.run('DELETE FROM tin_artifacts WHERE id = ?', [id]);
        db.save();
        logger.info(`删除古代锡器记录 #${id}: ${artifact.name}`);
        return { success: true, id, name: artifact.name };
    }

    getDynasties() {
        const result = db.query(`
            SELECT dynasty, COUNT(*) as artifact_count,
                   AVG(gloss_measured) as avg_gloss,
                   AVG(grain_size_estimated) as avg_grain_size
            FROM tin_artifacts 
            WHERE dynasty IS NOT NULL 
            GROUP BY dynasty 
            ORDER BY id
        `);
        return result;
    }

    getStatistics() {
        return db.queryOne(`
            SELECT 
                COUNT(*) as total_artifacts,
                AVG(gloss_measured) as avg_gloss,
                AVG(grain_size_estimated) as avg_grain_size,
                AVG(weight) as avg_weight,
                MIN(gloss_measured) as min_gloss,
                MAX(gloss_measured) as max_gloss
            FROM tin_artifacts
        `);
    }

    matchToArtifact(snapshotData) {
        const { gloss_score, grain_size, mold_type } = snapshotData;
        
        logger.info(`匹配古代锡器: 光泽=${gloss_score}, 晶粒度=${grain_size}, 模具=${mold_type}`);
        
        let sql = `
            SELECT *, 
                   ABS(gloss_measured - ?) as gloss_diff,
                   ABS(grain_size_estimated - ?) as grain_diff,
                   (ABS(gloss_measured - ?) * 0.6 + ABS(grain_size_estimated - ?) * 0.4) as match_score
            FROM tin_artifacts 
            WHERE gloss_measured IS NOT NULL AND grain_size_estimated IS NOT NULL
        `;
        
        const params = [gloss_score, grain_size, gloss_score, grain_size];
        
        const shapeMap = {
            'vessel': '鼎形器',
            'cup': '杯形器',
            'bowl': '碗形器',
            'plate': '盘形器'
        };
        
        if (mold_type && shapeMap[mold_type]) {
            sql += ' AND shape = ?';
            params.push(shapeMap[mold_type]);
        }
        
        sql += ' ORDER BY match_score ASC LIMIT 5';
        
        const matches = db.query(sql, params);
        
        return matches.map(m => ({
            ...m,
            match_score: Math.round(m.match_score * 10) / 10,
            match_percentage: Math.max(0, Math.round((100 - m.match_score * 5) * 10) / 10)
        }));
    }

    compareWithArtifact(snapshotData, artifactId) {
        const artifact = this.getArtifact(artifactId);
        if (!artifact) {
            throw new Error(`古代锡器记录 #${artifactId} 不存在`);
        }
        
        const { gloss_score, grain_size, roughness, quality_index } = snapshotData;
        
        const comparison = {
            artifact: {
                name: artifact.name,
                dynasty: artifact.dynasty,
                gloss: artifact.gloss_measured,
                grainSize: artifact.grain_size_estimated,
                shape: artifact.shape
            },
            casting: {
                gloss: gloss_score,
                grainSize: grain_size,
                roughness,
                qualityIndex: quality_index
            },
            differences: {
                gloss: gloss_score !== null && artifact.gloss_measured !== null 
                    ? Math.round((gloss_score - artifact.gloss_measured) * 10) / 10 
                    : null,
                grainSize: grain_size !== null && artifact.grain_size_estimated !== null 
                    ? Math.round((grain_size - artifact.grain_size_estimated) * 10) / 10 
                    : null
            },
            similarity: {
                gloss: gloss_score !== null && artifact.gloss_measured !== null 
                    ? Math.max(0, 100 - Math.abs(gloss_score - artifact.gloss_measured) * 1.5)
                    : null,
                grainSize: grain_size !== null && artifact.grain_size_estimated !== null 
                    ? Math.max(0, 100 - Math.abs(grain_size - artifact.grain_size_estimated) * 5)
                    : null,
                overall: null
            }
        };
        
        const validScores = [comparison.similarity.gloss, comparison.similarity.grainSize].filter(v => v !== null);
        if (validScores.length > 0) {
            comparison.similarity.overall = Math.round(
                validScores.reduce((a, b) => a + b, 0) / validScores.length * 10
            ) / 10;
        }
        
        return comparison;
    }

    getGlossByDynasty() {
        return db.query(`
            SELECT dynasty, 
                   AVG(gloss_measured) as avg_gloss,
                   MIN(gloss_measured) as min_gloss,
                   MAX(gloss_measured) as max_gloss,
                   COUNT(*) as artifact_count
            FROM tin_artifacts
            WHERE gloss_measured IS NOT NULL AND dynasty IS NOT NULL
            GROUP BY dynasty
            ORDER BY id
        `);
    }
}

module.exports = new ArtifactService();
