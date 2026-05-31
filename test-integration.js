const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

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

const output = [];
function log(msg) {
    console.log(msg);
    output.push(msg);
}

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
            database: {
                artifacts: artifactStats?.cnt || 0,
                recipes: recipeStats?.cnt || 0,
                snapshots: snapshotStats?.cnt || 0
            }
        }
    });
}));

app.use(notFoundHandler);
app.use(errorHandler);

function makeRequest(method, endpoint, data = null, timeout = 10000) {
    return new Promise((resolve, reject) => {
        const url = new URL('http://127.0.0.1:' + PORT + '/api' + endpoint);
        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method,
            headers: {
                'Content-Type': 'application/json',
            },
            timeout
        };

        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(body);
                    resolve({ status: res.statusCode, data: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, data: body });
                }
            });
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('请求超时'));
        });

        if (data && method !== 'GET') {
            req.write(JSON.stringify(data));
        }
        req.end();
    });
}

let testResults = [];
let paramId = null;
let snapshotId = null;
let analysisId = null;

async function runTests() {
    log('\n========================================');
    log('  API测试开始');
    log('========================================\n');

    try {
        log('1. 健康检查...');
        const health = await makeRequest('GET', '/health');
        log(`   ✓ 状态: ${health.status}, 数据库: ${health.data.data.database}`);
        testResults.push({ name: '健康检查', passed: true });

        log('\n2. API信息...');
        const info = await makeRequest('GET', '/info');
        log(`   ✓ 状态: ${info.status}`);
        log(`     文物: ${info.data.data.database.artifacts}件`);
        log(`     配方: ${info.data.data.database.recipes}个`);
        log(`     快照: ${info.data.data.database.snapshots}个`);
        testResults.push({ name: 'API信息', passed: true });

        log('\n3. 获取古代锡器列表...');
        const artifacts = await makeRequest('GET', '/artifacts');
        log(`   ✓ 状态: ${artifacts.status}, 数量: ${artifacts.data.data.length}`);
        if (artifacts.data.data.length > 0) {
            log(`     第一件: ${artifacts.data.data[0].name} (${artifacts.data.data[0].dynasty})`);
        }
        testResults.push({ name: '文物列表', passed: true });

        log('\n4. 获取工艺配方列表...');
        const recipes = await makeRequest('GET', '/recipes');
        log(`   ✓ 状态: ${recipes.status}, 数量: ${recipes.data.data.length}`);
        testResults.push({ name: '配方列表', passed: true });

        log('\n5. 保存工艺参数...');
        const paramData = {
            name: '测试工艺_' + Date.now(),
            temperature: 280,
            cooling_rate: 5,
            mold_type: 'vessel',
            notes: 'API自动化测试'
        };
        const params = await makeRequest('POST', '/params', paramData);
        log(`   ✓ 状态: ${params.status}, ID: ${params.data.data.id}`);
        paramId = params.data.data.id;
        testResults.push({ name: '保存工艺参数', passed: true });

        log('\n6. 获取工艺参数列表...');
        const paramsList = await makeRequest('GET', '/params');
        log(`   ✓ 状态: ${paramsList.status}, 数量: ${paramsList.data.data.length}`);
        testResults.push({ name: '参数列表', passed: true });

        log('\n7. 保存铸件快照...');
        const snapshotData = {
            name: '测试快照_' + Date.now(),
            temperature: 280,
            cooling_rate: 5,
            mold_type: 'vessel',
            gloss: 58.6,
            grain_size: 3.2,
            solidification_time: 12.5,
            max_fill_level: 1.0,
            cooling_gloss_map: JSON.stringify([
                { time: 0, temp: 280, gloss: 35.2 },
                { time: 2, temp: 260, gloss: 42.8 },
                { time: 5, temp: 232, gloss: 51.3 },
                { time: 8, temp: 228, gloss: 56.9 },
                { time: 12, temp: 227, gloss: 58.6 }
            ]),
            cooling_grain_map: JSON.stringify([
                { time: 5, temp: 232, grainSize: 3.8 },
                { time: 12, temp: 227, grainSize: 3.2 }
            ]),
            integrity_score: 85,
            quality_index: 8.1
        };
        const snapshot = await makeRequest('POST', '/snapshots', snapshotData);
        log(`   ✓ 状态: ${snapshot.status}`);
        if (snapshot.status !== 201) {
            log(`     错误详情: ${JSON.stringify(snapshot.data, null, 2)}`);
            throw new Error('快照保存失败');
        }
        snapshotId = snapshot.data.data.id;
        log(`     ID: ${snapshotId}`);
        testResults.push({ name: '保存快照', passed: true });

        log('\n8. 光泽分析...');
        const analysisData = {
            cooling_gloss_map: JSON.stringify([
                { time: 0, temp: 280, gloss: 35.2 },
                { time: 2, temp: 260, gloss: 42.8 },
                { time: 5, temp: 232, gloss: 51.3 },
                { time: 8, temp: 228, gloss: 56.9 },
                { time: 12, temp: 227, gloss: 58.6 }
            ]),
            grain_size: 3.2,
            gloss_score: 58.6,
            roughness: 1.5,
            oxide_thickness: 0.002,
            cooling_rate: 5,
            reflectivity: 56.2
        };
        const analysis = await makeRequest('POST', `/gloss/analyze/${snapshotId}`, analysisData);
        log(`   ✓ 状态: ${analysis.status}`);
        log(`     质量评级: ${analysis.data.data.quality_rating}`);
        log(`     光泽范围: ${analysis.data.data.gloss_min} ~ ${analysis.data.data.gloss_max}`);
        log(`     建议数量: ${analysis.data.data.analysis_notes.length}条`);
        analysisId = analysis.data.data.id;
        testResults.push({ name: '光泽分析', passed: true });

        log('\n9. 获取光泽曲线...');
        const curve = await makeRequest('GET', '/gloss/curve?cooling_rate=5&temperature=280&mold_type=vessel');
        log(`   ✓ 状态: ${curve.status}`);
        log(`     曲线点数: ${curve.data.data.curve.length}`);
        log(`     总时间: ${curve.data.data.totalTime}秒`);
        testResults.push({ name: '光泽曲线', passed: true });

        log('\n10. 文物匹配...');
        const matchData = {
            gloss_score: 58.6,
            grain_size: 3.2,
            roughness: 1.5,
            mold_type: 'vessel'
        };
        const match = await makeRequest('POST', '/artifacts/match', matchData);
        log(`   ✓ 状态: ${match.status}`);
        const matches = match.data.data.matches;
        log(`     匹配数: ${matches.length}`);
        if (matches.length > 0) {
            log(`     最佳匹配: ${matches[0].name}`);
            log(`     匹配度: ${matches[0].match_percentage.toFixed(1)}%`);
            log(`     光泽差异: ${matches[0].gloss_diff.toFixed(1)}`);
            log(`     晶粒度差异: ${matches[0].grain_diff.toFixed(1)}`);
        }
        testResults.push({ name: '文物匹配', passed: true });

        log('\n11. 获取光泽分析历史...');
        const glossList = await makeRequest('GET', '/gloss');
        log(`   ✓ 状态: ${glossList.status}, 数量: ${glossList.data.data.length}`);
        testResults.push({ name: '光泽分析历史', passed: true });

        log('\n12. 获取快照列表...');
        const snapshotList = await makeRequest('GET', '/snapshots');
        log(`   ✓ 状态: ${snapshotList.status}, 数量: ${snapshotList.data.data.length}`);
        testResults.push({ name: '快照列表', passed: true });

        log('\n13. 获取分析详情...');
        const analysisDetail = await makeRequest('GET', `/gloss/${analysisId}`);
        log(`   ✓ 状态: ${analysisDetail.status}`);
        log(`     质量评估: ${analysisDetail.data.data.qualityAssessment.label}`);
        log(`     建议数量: ${analysisDetail.data.data.recommendations.length}条`);
        testResults.push({ name: '分析详情', passed: true });

        log('\n========================================');
        log('  测试结果汇总');
        log('========================================\n');

        const passed = testResults.filter(t => t.passed).length;
        const total = testResults.length;

        testResults.forEach((r, i) => {
            const icon = r.passed ? '✓' : '✗';
            log(`${icon} ${r.name}`);
        });

        log(`\n总计: ${passed}/${total} 项测试通过`);

        if (passed === total) {
            log('\n========================================');
            log('  所有API测试通过 ✓');
            log('========================================\n');
            return true;
        } else {
            log('\n========================================');
            log(`  有 ${total - passed} 项测试失败`);
            log('========================================\n');
            return false;
        }

    } catch (error) {
        log(`\n✗ 测试失败: ${error.message}`);
        log(error.stack);
        return false;
    }
}

async function main() {
    try {
        log('========================================');
        log('  古代锡器铸造模拟 - 单进程集成测试');
        log('========================================\n');

        log('步骤1: 初始化数据库...');
        await db.init();
        log('✓ 数据库初始化完成\n');

        log('步骤2: 启动服务器...');
        const server = app.listen(PORT, () => {
            log(`✓ 服务器已启动: http://localhost:${PORT}\n`);
        });

        // 等待服务器启动
        await new Promise(resolve => setTimeout(resolve, 500));

        log('步骤3: 运行API测试...');
        const success = await runTests();

        // 保存输出到文件
        const outputPath = path.join(__dirname, 'test-results.txt');
        fs.writeFileSync(outputPath, output.join('\n'), 'utf8');
        log(`✓ 测试结果已保存到: ${outputPath}`);

        // 关闭服务器
        server.close(() => {
            log('✓ 服务器已关闭');
            try {
                db.close();
                log('✓ 数据库已关闭');
            } catch(e) {}
            
            process.exit(success ? 0 : 1);
        });

    } catch (err) {
        log('\n✗ 测试启动失败: ' + err.message);
        log(err.stack);
        
        try {
            const outputPath = path.join(__dirname, 'test-results.txt');
            fs.writeFileSync(outputPath, output.join('\n'), 'utf8');
        } catch(e) {}
        
        process.exit(1);
    }
}

// 超时保护
setTimeout(() => {
    log('\n✗ 测试超时 (120秒)');
    try {
        const outputPath = path.join(__dirname, 'test-results.txt');
        fs.writeFileSync(outputPath, output.join('\n'), 'utf8');
    } catch(e) {}
    process.exit(1);
}, 120000);

main();
