const express = require('express');
const path = require('path');
const config = require('./config');
const db = require('./server/models/database');
const logger = require('./server/middleware/logger');
const { 
    errorHandler, 
    notFoundHandler, 
    corsHandler,
    asyncHandler
} = require('./server/middleware');

const paramsRouter = require('./server/routes/params');
const snapshotsRouter = require('./server/routes/snapshots');
const artifactsRouter = require('./server/routes/artifacts');
const glossRouter = require('./server/routes/gloss');
const recipesRouter = require('./server/routes/recipes');

const app = express();
const PORT = config.server.port;

app.use(corsHandler);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
    logger.info(`${req.method} ${req.path}`, {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date().toISOString()
    });
    next();
});

app.use(express.static(path.join(__dirname, 'public')));
app.use('/src', express.static(path.join(__dirname, 'src')));

app.use('/api/params', paramsRouter);
app.use('/api/snapshots', snapshotsRouter);
app.use('/api/artifacts', artifactsRouter);
app.use('/api/gloss', glossRouter);
app.use('/api/recipes', recipesRouter);

app.get('/api/health', asyncHandler(async (req, res) => {
    const dbStatus = db.initialized ? 'connected' : 'initializing';
    res.json({
        success: true,
        data: {
            status: 'ok',
            timestamp: new Date().toISOString(),
            version: '1.0.0',
            database: dbStatus,
            uptime: process.uptime()
        }
    });
}));

app.get('/api/info', asyncHandler(async (req, res) => {
    const artifactStats = db.queryOne('SELECT COUNT(*) as cnt FROM tin_artifacts');
    const recipeStats = db.queryOne('SELECT COUNT(*) as cnt FROM process_recipes');
    const snapshotStats = db.queryOne('SELECT COUNT(*) as cnt FROM casting_snapshots');
    
    res.json({
        success: true,
        data: {
            name: '古代锡器铸造模拟系统',
            version: '1.0.0',
            description: '基于Canvas的古代锡器铸造全栈模拟应用，集成冶金学模型、光泽分析和工艺配方库',
            features: [
                'Canvas实时熔锡浇铸动画',
                '古代金属工艺框架（凝固、晶粒、流动性、表面质量）',
                '冷却-光泽-晶粒度关联计算与可视化',
                '古代锡器数据库（6件代表性文物）',
                '光泽分析服务（质量评级、工艺建议）',
                '工艺配方库（5个历史时期配方）',
                '文物匹配与相似度比较'
            ],
            database: {
                artifacts: artifactStats?.cnt || 0,
                recipes: recipeStats?.cnt || 0,
                snapshots: snapshotStats?.cnt || 0
            },
            techStack: {
                frontend: 'HTML5 Canvas + Vanilla JavaScript',
                backend: 'Node.js + Express',
                database: 'SQLite (sql.js)',
                framework: 'AncientMetallurgyFramework v1.0'
            }
        }
    });
}));

app.post('/api/backup', asyncHandler(async (req, res) => {
    const backupPath = db.backup();
    res.json({
        success: true,
        data: { backupPath, timestamp: new Date().toISOString() }
    });
}));

app.use(notFoundHandler);
app.use(errorHandler);

process.on('SIGTERM', () => {
    logger.info('收到SIGTERM信号，正在优雅关闭...');
    gracefulShutdown('SIGTERM');
});

process.on('SIGINT', () => {
    logger.info('收到SIGINT信号，正在优雅关闭...');
    gracefulShutdown('SIGINT');
});

process.on('uncaughtException', (err) => {
    logger.error('未捕获的异常', { error: err.message, stack: err.stack });
    gracefulShutdown('uncaughtException');
});

function gracefulShutdown(signal) {
    logger.info(`开始优雅关闭，信号: ${signal}`);
    try {
        db.close();
        logger.info('数据库已安全关闭');
    } catch (e) {
        logger.error('关闭数据库时出错', { error: e.message });
    }
    process.exit(0);
}

async function startServer() {
    try {
        logger.info('='.repeat(60));
        logger.info('古代锡器铸造模拟系统启动中...');
        logger.info('='.repeat(60));
        
        await db.init();
        
        app.listen(PORT, () => {
            logger.info(`服务器已启动: http://localhost:${PORT}`);
            logger.info(`API文档: http://localhost:${PORT}/api/info`);
            logger.info(`健康检查: http://localhost:${PORT}/api/health`);
            logger.info('='.repeat(60));
        });
    } catch (err) {
        logger.error('服务器启动失败', { error: err.message, stack: err.stack });
        process.exit(1);
    }
}

startServer();
