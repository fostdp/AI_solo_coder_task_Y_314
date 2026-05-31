const db = require('../models/database');
const logger = require('../middleware/logger');

class RecipeService {
    listRecipes(options = {}) {
        const { 
            limit = 50, 
            offset = 0, 
            moldType = null,
            historicalPeriod = null,
            activeOnly = true
        } = options;
        
        let sql = 'SELECT * FROM process_recipes WHERE 1=1';
        const params = [];
        
        if (activeOnly) {
            sql += ' AND is_active = 1';
        }
        if (moldType !== null) {
            sql += ' AND mold_type = ?';
            params.push(moldType);
        }
        if (historicalPeriod !== null) {
            sql += ' AND historical_period = ?';
            params.push(historicalPeriod);
        }
        
        sql += ' ORDER BY historical_period, id LIMIT ? OFFSET ?';
        params.push(limit, offset);
        
        return db.query(sql, params);
    }

    getRecipe(id) {
        return db.queryOne('SELECT * FROM process_recipes WHERE id = ?', [id]);
    }

    getRecipeByName(name) {
        return db.queryOne('SELECT * FROM process_recipes WHERE name = ?', [name]);
    }

    createRecipe(data) {
        const existing = this.getRecipeByName(data.name);
        if (existing) {
            throw new Error(`工艺配方 "${data.name}" 已存在`);
        }
        
        const stmt = db.prepare(`
            INSERT INTO process_recipes (
                name, description, temperature, cooling_rate, mold_type,
                target_grain_size, target_gloss, target_integrity,
                artifact_type, historical_period, success_rate, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        
        stmt.run([
            data.name, data.description, data.temperature, data.cooling_rate, data.mold_type,
            data.target_grain_size, data.target_gloss, data.target_integrity,
            data.artifact_type, data.historical_period, data.success_rate || 0.8,
            data.is_active !== undefined ? data.is_active : 1
        ]);
        stmt.free();
        db.save();
        
        const id = db.getLastInsertId('process_recipes');
        logger.info(`创建工艺配方: ${data.name} (ID: ${id})`);
        return this.getRecipe(id);
    }

    updateRecipe(id, data) {
        const recipe = this.getRecipe(id);
        if (!recipe) {
            throw new Error(`工艺配方 #${id} 不存在`);
        }
        
        if (data.name && data.name !== recipe.name) {
            const existing = this.getRecipeByName(data.name);
            if (existing) {
                throw new Error(`工艺配方 "${data.name}" 已存在`);
            }
        }
        
        const updates = [];
        const params = [];
        
        const allowedFields = ['name', 'description', 'temperature', 'cooling_rate', 
            'mold_type', 'target_grain_size', 'target_gloss', 'target_integrity',
            'artifact_type', 'historical_period', 'success_rate', 'is_active'];
        
        for (const field of allowedFields) {
            if (data[field] !== undefined) {
                updates.push(`${field} = ?`);
                params.push(data[field]);
            }
        }
        
        if (updates.length === 0) {
            return recipe;
        }
        
        params.push(id);
        db.run(`UPDATE process_recipes SET ${updates.join(', ')} WHERE id = ?`, params);
        db.save();
        
        logger.info(`更新工艺配方 #${id}`);
        return this.getRecipe(id);
    }

    deleteRecipe(id) {
        const recipe = this.getRecipe(id);
        if (!recipe) {
            throw new Error(`工艺配方 #${id} 不存在`);
        }
        
        db.run('DELETE FROM process_recipes WHERE id = ?', [id]);
        db.save();
        logger.info(`删除工艺配方 #${id}: ${recipe.name}`);
        return { success: true, id, name: recipe.name };
    }

    findBestRecipe(targetGloss, targetGrainSize, moldType = null) {
        logger.info(`查找最佳配方: 目标光泽=${targetGloss}, 目标晶粒度=${targetGrainSize}, 模具=${moldType}`);
        
        let sql = `
            SELECT *, 
                   ABS(target_gloss - ?) as gloss_diff,
                   ABS(target_grain_size - ?) as grain_diff,
                   (ABS(target_gloss - ?) * 0.5 + ABS(target_grain_size - ?) * 0.5) as match_score
            FROM process_recipes 
            WHERE is_active = 1
        `;
        
        const params = [targetGloss, targetGrainSize, targetGloss, targetGrainSize];
        
        if (moldType) {
            sql += ' AND mold_type = ?';
            params.push(moldType);
        }
        
        sql += ' ORDER BY match_score ASC, success_rate DESC LIMIT 3';
        
        const recipes = db.query(sql, params);
        
        return recipes.map(r => ({
            ...r,
            match_score: Math.round(r.match_score * 10) / 10,
            match_percentage: Math.max(0, Math.round((100 - r.match_score * 2) * 10) / 10)
        }));
    }

    applyRecipe(id, currentState) {
        const recipe = this.getRecipe(id);
        if (!recipe) {
            throw new Error(`工艺配方 #${id} 不存在`);
        }
        
        logger.info(`应用工艺配方: ${recipe.name} (ID: ${id})`);
        
        return {
            temperature: recipe.temperature,
            coolingRate: recipe.cooling_rate,
            moldType: recipe.mold_type,
            targetGloss: recipe.target_gloss,
            targetGrainSize: recipe.target_grain_size,
            targetIntegrity: recipe.target_integrity,
            recipeInfo: {
                id: recipe.id,
                name: recipe.name,
                description: recipe.description,
                historicalPeriod: recipe.historical_period,
                successRate: recipe.success_rate
            }
        };
    }

    getRecipeHistory(id) {
        const recipe = this.getRecipe(id);
        if (!recipe) {
            throw new Error(`工艺配方 #${id} 不存在`);
        }
        
        const snapshots = db.query(`
            SELECT cs.*, pp.name as param_name
            FROM casting_snapshots cs
            LEFT JOIN process_params pp ON cs.param_id = pp.id
            WHERE pp.temperature = ? AND pp.cooling_rate = ? AND pp.mold_type = ?
            ORDER BY cs.created_at DESC
            LIMIT 20
        `, [recipe.temperature, recipe.cooling_rate, recipe.mold_type]);
        
        const avgStats = snapshots.length > 0 ? {
            avgGloss: this._round(snapshots.reduce((a, s) => a + (s.gloss_score || 0), 0) / snapshots.length),
            avgIntegrity: this._round(snapshots.reduce((a, s) => a + (s.integrity_score || 0), 0) / snapshots.length),
            avgGrainSize: this._round(snapshots.reduce((a, s) => a + (s.grain_size || 0), 0) / snapshots.length),
            castCount: snapshots.length
        } : null;
        
        return {
            recipe,
            history: snapshots,
            stats: avgStats
        };
    }

    getAllHistoricalPeriods() {
        return db.query(`
            SELECT DISTINCT historical_period as period, COUNT(*) as recipe_count
            FROM process_recipes 
            WHERE historical_period IS NOT NULL
            GROUP BY historical_period
            ORDER BY id
        `);
    }

    compareRecipes(recipeIds) {
        const recipes = recipeIds.map(id => this.getRecipe(id)).filter(Boolean);
        if (recipes.length < 2) {
            throw new Error('至少需要2个配方进行对比');
        }
        
        return {
            count: recipes.length,
            parameters: ['temperature', 'cooling_rate', 'target_gloss', 'target_grain_size', 'target_integrity', 'success_rate'],
            recipes: recipes.map(r => ({
                id: r.id,
                name: r.name,
                temperature: r.temperature,
                cooling_rate: r.cooling_rate,
                target_gloss: r.target_gloss,
                target_grain_size: r.target_grain_size,
                target_integrity: r.target_integrity,
                success_rate: r.success_rate,
                historical_period: r.historical_period,
                mold_type: r.mold_type
            }))
        };
    }

    _round(value, decimals = 2) {
        const factor = Math.pow(10, decimals);
        return Math.round(value * factor) / factor;
    }
}

module.exports = new RecipeService();
