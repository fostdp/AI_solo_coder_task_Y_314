const logger = require('./logger');

function errorHandler(err, req, res, next) {
    logger.error(`请求错误: ${req.method} ${req.path}`, {
        message: err.message,
        stack: err.stack,
        statusCode: err.statusCode || 500
    });
    
    const statusCode = err.statusCode || 500;
    res.status(statusCode).json({
        success: false,
        error: {
            code: err.code || 'INTERNAL_ERROR',
            message: statusCode === 500 ? '服务器内部错误: ' + err.message : err.message,
            details: err.details || (process.env.NODE_ENV === 'development' ? err.stack : undefined)
        }
    });
}

function notFoundHandler(req, res, next) {
    const err = new Error(`未找到资源: ${req.method} ${req.path}`);
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    next(err);
}

function validateRequest(schema) {
    return (req, res, next) => {
        const errors = [];
        const data = { ...req.body, ...req.params, ...req.query };
        
        for (const [field, rules] of Object.entries(schema)) {
            const value = data[field];
            
            if (rules.required && (value === undefined || value === null || value === '')) {
                errors.push(`缺少必填字段: ${field}`);
                continue;
            }
            
            if (value === undefined || value === null) continue;
            
            if (rules.type && typeof value !== rules.type) {
                if (rules.type === 'number') {
                    const num = parseFloat(value);
                    if (isNaN(num)) {
                        errors.push(`字段 ${field} 必须是数字类型`);
                        continue;
                    }
                    req.body[field] = num;
                } else {
                    errors.push(`字段 ${field} 必须是 ${rules.type} 类型`);
                    continue;
                }
            }
            
            if (rules.min !== undefined && parseFloat(value) < rules.min) {
                errors.push(`字段 ${field} 不能小于 ${rules.min}`);
            }
            
            if (rules.max !== undefined && parseFloat(value) > rules.max) {
                errors.push(`字段 ${field} 不能大于 ${rules.max}`);
            }
            
            if (rules.enum && !rules.enum.includes(value)) {
                errors.push(`字段 ${field} 必须是以下值之一: ${rules.enum.join(', ')}`);
            }
            
            if (rules.pattern && !rules.pattern.test(String(value))) {
                errors.push(`字段 ${field} 格式不正确`);
            }
        }
        
        if (errors.length > 0) {
            const err = new Error('请求参数验证失败');
            err.statusCode = 400;
            err.code = 'VALIDATION_ERROR';
            err.details = errors;
            next(err);
            return;
        }
        
        next();
    };
}

function asyncHandler(fn) {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}

function corsHandler(req, res, next) {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.status(204).end();
    }
    next();
}

module.exports = {
    errorHandler,
    notFoundHandler,
    validateRequest,
    asyncHandler,
    corsHandler
};
