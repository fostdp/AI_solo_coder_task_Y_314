const express = require('express');
const router = express.Router();
const db = require('../models/database');
const { validateRequest, asyncHandler } = require('../middleware');
const logger = require('../middleware/logger');

const paramSchema = {
    name: { required: true, type: 'string' },
    temperature: { required: true, type: 'number', min: 232, max: 500 },
    cooling_rate: { required: true, type: 'number', min: 1, max: 30 },
    mold_type: { required: true, type: 'string', enum: ['vessel', 'cup', 'bowl', 'plate'] },
    notes: { type: 'string' }
};

router.get('/', asyncHandler(async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;
    
    const params = db.query(
        'SELECT * FROM process_params ORDER BY created_at DESC LIMIT ? OFFSET ?',
        [limit, offset]
    );
    
    const total = db.queryOne('SELECT COUNT(*) as cnt FROM process_params').cnt;
    
    res.json({
        success: true,
        data: params,
        pagination: { limit, offset, total }
    });
}));

router.get('/:id', asyncHandler(async (req, res) => {
    const param = db.queryOne('SELECT * FROM process_params WHERE id = ?', [req.params.id]);
    if (!param) {
        const err = new Error('工艺参数不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    const snapshots = db.query(
        'SELECT * FROM casting_snapshots WHERE param_id = ? ORDER BY created_at DESC LIMIT 10',
        [req.params.id]
    );
    
    res.json({
        success: true,
        data: { ...param, snapshots }
    });
}));

router.post('/', validateRequest(paramSchema), asyncHandler(async (req, res) => {
    const { name, temperature, cooling_rate, mold_type, notes } = req.body;
    
    const stmt = db.prepare(`
        INSERT INTO process_params (name, temperature, cooling_rate, mold_type, notes)
        VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run([name, temperature, cooling_rate, mold_type, notes || null]);
    stmt.free();
    db.save();
    
    const id = db.getLastInsertId('process_params');
    const param = db.queryOne('SELECT * FROM process_params WHERE id = ?', [id]);
    
    logger.info(`创建工艺参数: ${name} (ID: ${id})`, { temperature, cooling_rate, mold_type });
    
    res.status(201).json({
        success: true,
        data: param
    });
}));

router.put('/:id', asyncHandler(async (req, res) => {
    const param = db.queryOne('SELECT * FROM process_params WHERE id = ?', [req.params.id]);
    if (!param) {
        const err = new Error('工艺参数不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    const updates = [];
    const params = [];
    const allowedFields = ['name', 'temperature', 'cooling_rate', 'mold_type', 'notes'];
    
    for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
            updates.push(`${field} = ?`);
            params.push(req.body[field]);
        }
    }
    
    if (updates.length > 0) {
        params.push(req.params.id);
        db.run(`UPDATE process_params SET ${updates.join(', ')} WHERE id = ?`, params);
        db.save();
        logger.info(`更新工艺参数 #${req.params.id}`);
    }
    
    const updated = db.queryOne('SELECT * FROM process_params WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
    const param = db.queryOne('SELECT * FROM process_params WHERE id = ?', [req.params.id]);
    if (!param) {
        const err = new Error('工艺参数不存在');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
    }
    
    db.run('DELETE FROM casting_snapshots WHERE param_id = ?', [req.params.id]);
    db.run('DELETE FROM process_params WHERE id = ?', [req.params.id]);
    db.save();
    
    logger.info(`删除工艺参数 #${req.params.id}: ${param.name}`);
    
    res.json({ success: true, message: '删除成功', id: parseInt(req.params.id) });
}));

module.exports = router;
