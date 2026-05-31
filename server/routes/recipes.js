const express = require('express');
const router = express.Router();
const { validateRequest, asyncHandler } = require('../middleware');
const logger = require('../middleware/logger');
const recipeService = require('../services/recipe');

router.get('/', asyncHandler(async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;
    const moldType = req.query.mold_type || null;
    const historicalPeriod = req.query.historical_period || null;
    const activeOnly = req.query.active_only !== 'false';
    
    const recipes = recipeService.listRecipes({
        limit, offset, moldType, historicalPeriod, activeOnly
    });
    
    res.json({
        success: true,
        data: recipes,
        pagination: { limit, offset }
    });
}));

router.get('/periods', asyncHandler(async (req, res) => {
    const periods = recipeService.getAllHistoricalPeriods();
    res.json({ success: true, data: periods });
}));

router.get('/find-best', asyncHandler(async (req, res) => {
    const targetGloss = parseFloat(req.query.target_gloss);
    const targetGrainSize = parseFloat(req.query.target_grain_size);
    const moldType = req.query.mold_type || null;
    
    if (isNaN(targetGloss) || isNaN(targetGrainSize)) {
        const err = new Error('缺少 target_gloss 或 target_grain_size 参数');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    const recipes = recipeService.findBestRecipe(targetGloss, targetGrainSize, moldType);
    res.json({
        success: true,
        data: {
            target: { targetGloss, targetGrainSize, moldType },
            recommendations: recipes
        }
    });
}));

router.get('/:id', asyncHandler(async (req, res) => {
    const recipe = recipeService.getRecipe(req.params.id);
    if (!recipe) {
        const err = new Error('工艺配方不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    res.json({ success: true, data: recipe });
}));

router.get('/:id/history', asyncHandler(async (req, res) => {
    const history = recipeService.getRecipeHistory(req.params.id);
    res.json({ success: true, data: history });
}));

const recipeSchema = {
    name: { required: true, type: 'string' },
    temperature: { required: true, type: 'number', min: 232, max: 500 },
    cooling_rate: { required: true, type: 'number', min: 1, max: 30 },
    mold_type: { required: true, type: 'string', enum: ['vessel', 'cup', 'bowl', 'plate'] },
    target_gloss: { type: 'number', min: 0, max: 100 },
    target_grain_size: { type: 'number', min: 1, max: 50 },
    target_integrity: { type: 'number', min: 0, max: 100 }
};

router.post('/', validateRequest(recipeSchema), asyncHandler(async (req, res) => {
    const recipe = recipeService.createRecipe(req.body);
    res.status(201).json({ success: true, data: recipe });
}));

router.post('/:id/apply', asyncHandler(async (req, res) => {
    const application = recipeService.applyRecipe(req.params.id, req.body);
    res.json({ success: true, data: application });
}));

router.put('/:id', asyncHandler(async (req, res) => {
    const recipe = recipeService.updateRecipe(req.params.id, req.body);
    res.json({ success: true, data: recipe });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
    const result = recipeService.deleteRecipe(req.params.id);
    res.json({ success: true, data: result });
}));

router.post('/compare', asyncHandler(async (req, res) => {
    const { recipe_ids } = req.body;
    
    if (!Array.isArray(recipe_ids) || recipe_ids.length < 2) {
        const err = new Error('至少需要提供 2 个 recipe_id 进行对比');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    
    const comparison = recipeService.compareRecipes(recipe_ids);
    res.json({ success: true, data: comparison });
}));

module.exports = router;
