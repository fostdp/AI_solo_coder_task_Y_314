const express = require('express');
const router = express.Router();
const db = require('../models/database');
const { validateRequest, asyncHandler } = require('../middleware');
const logger = require('../middleware/logger');
const glossAnalysisService = require('../services/glossAnalysis');

router.get('/', asyncHandler(async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;
    const paramId = req.query.param_id;
    const minGloss = req.query.min_gloss ? parseFloat(req.query.min_gloss) : null;
    const maxGloss = req.query.max_gloss ? parseFloat(req.query.max_gloss) : null;
    
    let sql = 'SELECT * FROM casting_snapshots WHERE 1=1';
    const params = [];
    
    if (paramId) {
        sql += ' AND param_id = ?';
        params.push(paramId);
    }
    if (minGloss !== null) {
        sql += ' AND gloss_score >= ?';
        params.push(minGloss);
    }
    if (maxGloss !== null) {
        sql += ' AND gloss_score <= ?';
        params.push(maxGloss);
    }
    
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    
    const snapshots = db.query(sql, params);
    const total = db.queryOne('SELECT COUNT(*) as cnt FROM casting_snapshots').cnt;
    
    res.json({
        success: true,
        data: snapshots,
        pagination: { limit, offset, total }
    });
}));

router.get('/:id', asyncHandler(async (req, res) => {
    const snapshot = db.queryOne('SELECT * FROM casting_snapshots WHERE id = ?', [req.params.id]);
    if (!snapshot) {
        const err = new Error('快照不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    let snapshotData = {};
    if (snapshot.snapshot_data) {
        try { snapshotData = JSON.parse(snapshot.snapshot_data); } catch(e) {}
    }
    let coolingGlossMap = [];
    if (snapshot.cooling_gloss_map) {
        try { coolingGlossMap = JSON.parse(snapshot.cooling_gloss_map); } catch(e) {}
    }
    let coolingGrainMap = [];
    if (snapshot.cooling_grain_map) {
        try { coolingGrainMap = JSON.parse(snapshot.cooling_grain_map); } catch(e) {}
    }
    
    res.json({
        success: true,
        data: {
            ...snapshot,
            snapshot_data: snapshotData,
            cooling_gloss_map: coolingGlossMap,
            cooling_grain_map: coolingGrainMap
        }
    });
}));

router.post('/', asyncHandler(async (req, res, next) => {
    try {
        const {
            param_id, name, temperature, cooling_rate, mold_type,
            integrity_score, gloss_score, gloss, shrinkage, solidification_time,
            solidus_temp, cooling_curve_data, grain_size, dendrite_arm_spacing, secondary_das,
            nucleation_rate, growth_rate, porosity, fluidity_index, viscosity, fill_level,
            max_fill_level, critical_fill_temp, roughness, oxide_thickness, quality_index,
            cooling_gloss_map, cooling_grain_map, snapshot_data, reflectivity
        } = req.body;

        const finalGlossScore = gloss_score !== undefined ? gloss_score : gloss;
        const finalFillLevel = fill_level !== undefined ? fill_level : max_fill_level;

        const stmt = db.prepare(`
            INSERT INTO casting_snapshots (
                param_id, name, temperature, cooling_rate, mold_type,
                integrity_score, gloss_score, shrinkage, solidification_time,
                solidus_temp, cooling_curve_data, grain_size, dendrite_arm_spacing, secondary_das,
                nucleation_rate, growth_rate, porosity, fluidity_index, viscosity, fill_level,
                max_fill_level, critical_fill_temp, roughness, oxide_thickness, quality_index,
                cooling_gloss_map, cooling_grain_map, reflectivity, snapshot_data
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        function toNull(val) {
            return val === undefined ? null : val;
        }

        stmt.run([
            toNull(param_id),
            toNull(name),
            toNull(temperature),
            toNull(cooling_rate),
            toNull(mold_type),
            toNull(integrity_score),
            toNull(finalGlossScore),
            toNull(shrinkage),
            toNull(solidification_time),
            toNull(solidus_temp),
            toNull(cooling_curve_data),
            toNull(grain_size),
            toNull(dendrite_arm_spacing),
            toNull(secondary_das),
            toNull(nucleation_rate),
            toNull(growth_rate),
            toNull(porosity),
            toNull(fluidity_index),
            toNull(viscosity),
            toNull(finalFillLevel),
            toNull(max_fill_level),
            toNull(critical_fill_temp),
            toNull(roughness),
            toNull(oxide_thickness),
            toNull(quality_index),
            toNull(cooling_gloss_map),
            toNull(cooling_grain_map),
            toNull(reflectivity),
            toNull(snapshot_data)
        ]);
        stmt.free();
        db.save();

        const id = db.getLastInsertId('casting_snapshots');
        logger.info(`创建铸件快照 #${id}`, { name, temperature, cooling_rate, gloss: finalGlossScore, grain_size, quality_index });

        const snapshot = db.queryOne('SELECT * FROM casting_snapshots WHERE id = ?', [id]);

        try {
            const analysisData = {
                ...req.body,
                gloss_score: finalGlossScore
            };
            const analysis = glossAnalysisService.analyzeSnapshot(id, analysisData);
            logger.info(`自动光泽分析完成 #${analysis.id}`);
        } catch (e) {
            logger.warn(`自动光泽分析失败: ${e.message}`);
        }

        res.status(201).json({
            success: true,
            data: snapshot
        });
    } catch (err) {
        logger.error('保存快照时发生错误', { 
            message: err?.message || String(err), 
            stack: err?.stack 
        });
        next(err instanceof Error ? err : new Error(String(err)));
    }
}));

router.delete('/:id', asyncHandler(async (req, res) => {
    const snapshot = db.queryOne('SELECT * FROM casting_snapshots WHERE id = ?', [req.params.id]);
    if (!snapshot) {
        const err = new Error('快照不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    db.run('DELETE FROM gloss_analysis WHERE snapshot_id = ?', [req.params.id]);
    db.run('DELETE FROM casting_snapshots WHERE id = ?', [req.params.id]);
    db.save();
    
    logger.info(`删除铸件快照 #${req.params.id}`);
    
    res.json({ success: true, message: '删除成功', id: parseInt(req.params.id) });
}));

router.get('/:id/cooling-curve', asyncHandler(async (req, res) => {
    const snapshot = db.queryOne('SELECT cooling_curve_data, cooling_gloss_map, cooling_grain_map FROM casting_snapshots WHERE id = ?', [req.params.id]);
    if (!snapshot) {
        const err = new Error('快照不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    let coolingCurve = [];
    let glossMap = [];
    let grainMap = [];
    
    try { coolingCurve = JSON.parse(snapshot.cooling_curve_data || '[]'); } catch(e) {}
    try { glossMap = JSON.parse(snapshot.cooling_gloss_map || '[]'); } catch(e) {}
    try { grainMap = JSON.parse(snapshot.cooling_grain_map || '[]'); } catch(e) {}
    
    const combined = coolingCurve.map(cc => {
        const glossPoint = glossMap.find(g => g.time === cc.time);
        const grainPoint = grainMap.find(g => g.time === cc.time);
        return {
            time: cc.time,
            temp: cc.temp,
            gloss: glossPoint?.gloss || null,
            reflectivity: glossPoint?.reflectivity || null,
            grainSize: grainPoint?.grainSize || null,
            solidFrac: grainPoint?.solidFrac || null
        };
    });
    
    res.json({
        success: true,
        data: {
            snapshotId: parseInt(req.params.id),
            coolingCurve,
            glossMap: glossMap.filter(p => p.gloss !== null),
            grainMap: grainMap.filter(p => p.grainSize !== null),
            combined
        }
    });
}));

router.get('/statistics/summary', asyncHandler(async (req, res) => {
    const stats = db.queryOne(`
        SELECT 
            COUNT(*) as total_snapshots,
            AVG(integrity_score) as avg_integrity,
            AVG(gloss_score) as avg_gloss,
            AVG(grain_size) as avg_grain_size,
            AVG(shrinkage) as avg_shrinkage,
            AVG(quality_index) as avg_quality,
            MIN(gloss_score) as min_gloss,
            MAX(gloss_score) as max_gloss
        FROM casting_snapshots
    `);
    
    const recent = db.query(`
        SELECT id, gloss_score, grain_size, integrity_score, quality_index, created_at
        FROM casting_snapshots
        ORDER BY created_at DESC
        LIMIT 5
    `);
    
    const byMold = db.query(`
        SELECT 
            pp.mold_type, 
            COUNT(*) as count,
            AVG(cs.gloss_score) as avg_gloss,
            AVG(cs.grain_size) as avg_grain_size
        FROM casting_snapshots cs
        LEFT JOIN process_params pp ON cs.param_id = pp.id
        WHERE pp.mold_type IS NOT NULL
        GROUP BY pp.mold_type
    `);
    
    res.json({
        success: true,
        data: {
            overall: stats,
            recentSnapshots: recent,
            byMoldType: byMold
        }
    });
}));

module.exports = router;
