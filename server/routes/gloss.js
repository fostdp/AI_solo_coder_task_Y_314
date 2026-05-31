const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware');
const logger = require('../middleware/logger');
const glossAnalysisService = require('../services/glossAnalysis');

router.get('/', asyncHandler(async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;
    const minGloss = req.query.min_gloss ? parseFloat(req.query.min_gloss) : null;
    const maxGloss = req.query.max_gloss ? parseFloat(req.query.max_gloss) : null;
    const qualityRating = req.query.quality_rating || null;
    
    const analyses = glossAnalysisService.listAnalyses({
        limit, offset, minGloss, maxGloss, qualityRating
    });
    
    res.json({
        success: true,
        data: analyses,
        pagination: { limit, offset }
    });
}));

router.get('/statistics', asyncHandler(async (req, res) => {
    const stats = glossAnalysisService.getGlossStatistics();
    res.json({ success: true, data: stats });
}));

router.get('/curve', asyncHandler(async (req, res) => {
    const coolingRate = req.query.cooling_rate ? parseFloat(req.query.cooling_rate) : 5;
    const temperature = req.query.temperature ? parseFloat(req.query.temperature) : 280;
    const moldType = req.query.mold_type || 'vessel';
    
    const curveData = glossAnalysisService.generateGlossCurve(coolingRate, temperature, moldType);
    res.json({ success: true, data: curveData });
}));

router.get('/snapshot/:snapshotId', asyncHandler(async (req, res) => {
    const analysis = glossAnalysisService.getAnalysisBySnapshot(req.params.snapshotId);
    if (!analysis) {
        const err = new Error('该快照的光泽分析不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    res.json({ success: true, data: analysis });
}));

router.get('/:id', asyncHandler(async (req, res) => {
    const report = glossAnalysisService.generateGlossReport(req.params.id);
    if (!report) {
        const err = new Error('光泽分析不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    res.json({ success: true, data: report });
}));

router.get('/:id/curve', asyncHandler(async (req, res) => {
    const analysis = glossAnalysisService.getAnalysis(req.params.id);
    if (!analysis) {
        const err = new Error('光泽分析不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    const curveData = glossAnalysisService.getGlossCurveData(analysis.snapshot_id);
    res.json({ success: true, data: curveData });
}));

router.get('/:id/report', asyncHandler(async (req, res) => {
    const report = glossAnalysisService.generateGlossReport(req.params.id);
    if (!report) {
        const err = new Error('光泽分析报告生成失败');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    res.json({ success: true, data: report });
}));

router.post('/', asyncHandler(async (req, res) => {
    const { snapshot_id, snapshot_data } = req.body;
    
    if (!snapshot_id) {
        const err = new Error('缺少 snapshot_id 参数');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    const analysis = glossAnalysisService.analyzeSnapshot(snapshot_id, snapshot_data || {});
    res.status(201).json({ success: true, data: analysis });
}));

router.post('/analyze/:snapshotId', asyncHandler(async (req, res) => {
    const snapshotId = parseInt(req.params.snapshotId);
    const snapshotData = req.body || {};
    
    if (!snapshotId || isNaN(snapshotId)) {
        const err = new Error('无效的 snapshot_id 参数');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    logger.info(`API调用: 光泽分析快照 #${snapshotId}`);
    const analysis = glossAnalysisService.analyzeSnapshot(snapshotId, snapshotData);
    res.status(201).json({ success: true, data: analysis });
}));

router.post('/compare', asyncHandler(async (req, res) => {
    const { analysis_ids } = req.body;
    
    if (!Array.isArray(analysis_ids) || analysis_ids.length < 2) {
        const err = new Error('至少需要提供 2 个 analysis_id 进行对比');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    const comparison = glossAnalysisService.compareAnalyses(analysis_ids);
    res.json({ success: true, data: comparison });
}));

module.exports = router;
