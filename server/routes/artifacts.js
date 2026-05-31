const express = require('express');
const router = express.Router();
const { validateRequest, asyncHandler } = require('../middleware');
const logger = require('../middleware/logger');
const artifactService = require('../services/artifact');

router.get('/', asyncHandler(async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;
    const dynasty = req.query.dynasty || null;
    const shape = req.query.shape || null;
    const minGloss = req.query.min_gloss ? parseFloat(req.query.min_gloss) : null;
    const maxGloss = req.query.max_gloss ? parseFloat(req.query.max_gloss) : null;
    const search = req.query.search || null;
    
    const artifacts = artifactService.listArtifacts({
        limit, offset, dynasty, shape, minGloss, maxGloss, search
    });
    
    res.json({
        success: true,
        data: artifacts,
        pagination: { limit, offset }
    });
}));

router.get('/dynasties', asyncHandler(async (req, res) => {
    const dynasties = artifactService.getDynasties();
    res.json({ success: true, data: dynasties });
}));

router.get('/statistics', asyncHandler(async (req, res) => {
    const stats = artifactService.getStatistics();
    const glossByDynasty = artifactService.getGlossByDynasty();
    res.json({ success: true, data: { overall: stats, glossByDynasty } });
}));

router.get('/:id', asyncHandler(async (req, res) => {
    const artifact = artifactService.getArtifact(req.params.id);
    if (!artifact) {
        const err = new Error('古代锡器记录不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    res.json({ success: true, data: artifact });
}));

const artifactSchema = {
    name: { required: true, type: 'string' },
    dynasty: { type: 'string' },
    period: { type: 'string' },
    material: { type: 'string' },
    shape: { type: 'string' },
    gloss_measured: { type: 'number', min: 0, max: 100 },
    grain_size_estimated: { type: 'number', min: 1, max: 50 }
};

router.post('/', validateRequest(artifactSchema), asyncHandler(async (req, res) => {
    const artifact = artifactService.createArtifact(req.body);
    res.status(201).json({ success: true, data: artifact });
}));

router.put('/:id', asyncHandler(async (req, res) => {
    const artifact = artifactService.updateArtifact(req.params.id, req.body);
    res.json({ success: true, data: artifact });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
    const result = artifactService.deleteArtifact(req.params.id);
    res.json({ success: true, data: result });
}));

router.post('/match', asyncHandler(async (req, res) => {
    const { gloss_score, grain_size, mold_type } = req.body;
    
    if (gloss_score === undefined || grain_size === undefined) {
        const err = new Error('缺少 gloss_score 或 grain_size 参数');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    const matches = artifactService.matchToArtifact({
        gloss_score, grain_size, mold_type
    });
    
    res.json({
        success: true,
        data: {
            input: { gloss_score, grain_size, mold_type },
            matches
        }
    });
}));

router.post('/compare/:artifactId', asyncHandler(async (req, res) => {
    const { gloss_score, grain_size, roughness, quality_index } = req.body;
    const artifactId = parseInt(req.params.artifactId);
    
    if (gloss_score === undefined || grain_size === undefined) {
        const err = new Error('缺少 gloss_score 或 grain_size 参数');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    const comparison = artifactService.compareWithArtifact(
        { gloss_score, grain_size, roughness, quality_index },
        artifactId
    );
    
    res.json({ success: true, data: comparison });
}));

module.exports = router;
