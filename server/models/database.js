const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const logger = require('../middleware/logger');
const config = require('../../config');

class Database {
    constructor() {
        this.db = null;
        this.initialized = false;
    }

    async init() {
        if (this.initialized) return this.db;
        
        logger.info('初始化数据库连接...');
        const SQL = await initSqlJs();
        
        const dbDir = path.dirname(config.database.path);
        if (!fs.existsSync(dbDir)) {
            fs.mkdirSync(dbDir, { recursive: true });
            logger.info(`创建数据库目录: ${dbDir}`);
        }

        if (fs.existsSync(config.database.path)) {
            logger.info(`加载现有数据库: ${config.database.path}`);
            const buf = fs.readFileSync(config.database.path);
            this.db = new SQL.Database(buf);
        } else {
            logger.info('创建新数据库');
            this.db = new SQL.Database();
        }

        await this._createTables();
        await this._addMissingColumns();
        await this._insertSeedData();
        
        this.initialized = true;
        this.save();
        logger.info('数据库初始化完成');
        
        return this.db;
    }

    async _createTables() {
        logger.debug('创建数据库表结构...');
        
        this.db.run(`
            CREATE TABLE IF NOT EXISTS process_params (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                temperature REAL NOT NULL,
                cooling_rate REAL NOT NULL,
                mold_type TEXT NOT NULL,
                notes TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        this.db.run(`
            CREATE TABLE IF NOT EXISTS casting_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                param_id INTEGER,
                name TEXT,
                temperature REAL,
                cooling_rate REAL,
                mold_type TEXT,
                integrity_score REAL,
                gloss_score REAL,
                shrinkage REAL,
                solidification_time REAL,
                solidus_temp REAL,
                cooling_curve_data TEXT,
                grain_size REAL,
                dendrite_arm_spacing REAL,
                secondary_das REAL,
                nucleation_rate REAL,
                growth_rate REAL,
                porosity REAL,
                fluidity_index REAL,
                viscosity REAL,
                fill_level REAL,
                max_fill_level REAL,
                critical_fill_temp REAL,
                roughness REAL,
                oxide_thickness REAL,
                quality_index REAL,
                cooling_gloss_map TEXT,
                cooling_grain_map TEXT,
                reflectivity REAL,
                snapshot_data TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (param_id) REFERENCES process_params(id)
            )
        `);

        this.db.run(`
            CREATE TABLE IF NOT EXISTS tin_artifacts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                dynasty TEXT,
                period TEXT,
                material TEXT,
                shape TEXT,
                dimensions TEXT,
                weight REAL,
                gloss_measured REAL,
                grain_size_estimated REAL,
                provenance TEXT,
                description TEXT,
                image_url TEXT,
                historical_significance TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        this.db.run(`
            CREATE TABLE IF NOT EXISTS gloss_analysis (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                snapshot_id INTEGER,
                cooling_rate REAL,
                grain_size REAL,
                gloss_final REAL,
                gloss_max REAL,
                gloss_min REAL,
                gloss_mean REAL,
                reflectivity_final REAL,
                roughness REAL,
                oxide_thickness REAL,
                quality_rating TEXT,
                analysis_notes TEXT,
                cooling_gloss_correlation TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (snapshot_id) REFERENCES casting_snapshots(id)
            )
        `);

        this.db.run(`
            CREATE TABLE IF NOT EXISTS process_recipes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                description TEXT,
                temperature REAL NOT NULL,
                cooling_rate REAL NOT NULL,
                mold_type TEXT NOT NULL,
                target_grain_size REAL,
                target_gloss REAL,
                target_integrity REAL,
                artifact_type TEXT,
                historical_period TEXT,
                success_rate REAL,
                is_active INTEGER DEFAULT 1,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
    }

    async _addMissingColumns() {
        const columnsToAdd = [
            { table: 'casting_snapshots', column: 'name TEXT' },
            { table: 'casting_snapshots', column: 'temperature REAL' },
            { table: 'casting_snapshots', column: 'cooling_rate REAL' },
            { table: 'casting_snapshots', column: 'mold_type TEXT' },
            { table: 'casting_snapshots', column: 'solidus_temp REAL' },
            { table: 'casting_snapshots', column: 'cooling_curve_data TEXT' },
            { table: 'casting_snapshots', column: 'secondary_das REAL' },
            { table: 'casting_snapshots', column: 'nucleation_rate REAL' },
            { table: 'casting_snapshots', column: 'growth_rate REAL' },
            { table: 'casting_snapshots', column: 'fluidity_index REAL' },
            { table: 'casting_snapshots', column: 'viscosity REAL' },
            { table: 'casting_snapshots', column: 'max_fill_level REAL' },
            { table: 'casting_snapshots', column: 'critical_fill_temp REAL' },
            { table: 'casting_snapshots', column: 'roughness REAL' },
            { table: 'casting_snapshots', column: 'oxide_thickness REAL' },
            { table: 'casting_snapshots', column: 'quality_index REAL' },
            { table: 'casting_snapshots', column: 'cooling_gloss_map TEXT' },
            { table: 'casting_snapshots', column: 'cooling_grain_map TEXT' },
            { table: 'casting_snapshots', column: 'reflectivity REAL' },
            { table: 'process_params', column: 'notes TEXT' }
        ];

        for (const { table, column } of columnsToAdd) {
            try {
                this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`);
                logger.debug(`添加列 ${table}.${column}`);
            } catch (e) {
                if (!e.message.includes('duplicate column name')) {
                    logger.debug(`列已存在或添加失败: ${table}.${column} - ${e.message}`);
                }
            }
        }

        // 修复gloss_analysis表中cooling_gloss_correlation字段类型
        try {
            const pragmaResult = this.db.exec("PRAGMA table_info(gloss_analysis)");
            if (pragmaResult.length > 0) {
                const columns = pragmaResult[0].values;
                const corrCol = columns.find(c => c[1] === 'cooling_gloss_correlation');
                if (corrCol && corrCol[2] === 'REAL') {
                    logger.info('检测到gloss_analysis表字段类型错误，正在重建表...');
                    
                    // 重建表以修复字段类型
                    this.db.exec(`
                        CREATE TABLE IF NOT EXISTS gloss_analysis_new (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            snapshot_id INTEGER,
                            cooling_rate REAL,
                            grain_size REAL,
                            gloss_final REAL,
                            gloss_max REAL,
                            gloss_min REAL,
                            gloss_mean REAL,
                            reflectivity_final REAL,
                            roughness REAL,
                            oxide_thickness REAL,
                            quality_rating TEXT,
                            analysis_notes TEXT,
                            cooling_gloss_correlation TEXT,
                            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                            FOREIGN KEY (snapshot_id) REFERENCES casting_snapshots(id)
                        )
                    `);
                    
                    // 复制数据
                    this.db.exec(`
                        INSERT INTO gloss_analysis_new 
                        SELECT id, snapshot_id, cooling_rate, grain_size, gloss_final, 
                               gloss_max, gloss_min, gloss_mean, reflectivity_final, 
                               roughness, oxide_thickness, quality_rating, analysis_notes, 
                               cooling_gloss_correlation, created_at 
                        FROM gloss_analysis
                    `);
                    
                    // 替换表
                    this.db.exec('DROP TABLE gloss_analysis');
                    this.db.exec('ALTER TABLE gloss_analysis_new RENAME TO gloss_analysis');
                    
                    logger.info('gloss_analysis表重建完成，字段类型已修复');
                }
            }
        } catch (e) {
            logger.warn(`修复gloss_analysis表字段类型失败: ${e.message}`);
        }
    }

    async _insertSeedData() {
        const artifactCount = this.db.exec('SELECT COUNT(*) as cnt FROM tin_artifacts')[0]?.values[0]?.[0] || 0;
        if (artifactCount === 0) {
            logger.info('插入古代锡器种子数据...');
            const artifacts = [
                ['司母戊鼎锡残片', '商朝', '晚期', '青铜锡合金', '鼎形器', '残片', 0.5, 65.0, 8.5, '河南安阳', '商代晚期王室祭祀用鼎锡质残片，表面光泽度较高，晶粒细小', null, '研究商代铸造工艺的重要实物'],
                ['越王勾践剑锡层', '春秋', '晚期', '高锡青铜', '剑形器', '55.7cm', 0.875, 72.5, 6.2, '湖北江陵', '春秋时期越国宝剑表面锡镀层，光泽极佳', null, '古代锡器表面处理工艺巅峰之作'],
                ['曾侯乙编钟锡件', '战国', '早期', '锡青铜', '钟形器', '整套', 2567, 58.0, 10.5, '湖北随州', '战国早期曾侯乙墓出土编钟锡质构件', null, '古代音乐史与铸造史的重大发现'],
                ['汉代锡制温酒器', '汉朝', '西汉', '纯锡', '杯形器', '12.5cm', 0.35, 68.0, 7.8, '河北满城', '中山靖王刘胜墓出土锡制温酒器', null, '反映西汉贵族生活的重要器物'],
                ['唐代锡制茶具', '唐朝', '中期', '锡铅合金', '碗形器', '18cm', 0.42, 55.0, 9.8, '陕西西安', '唐代宫廷茶具锡质构件，陆羽《茶经》有载', null, '研究唐代茶文化的实物资料'],
                ['宋代锡制酒注', '宋朝', '北宋', '纯锡', '瓶形器', '22cm', 0.68, 62.0, 8.2, '河南开封', '北宋东京城遗址出土锡制酒注', null, '宋代市井文化和酒文化的见证']
            ];
            
            const stmt = this.db.prepare('INSERT INTO tin_artifacts (name, dynasty, period, material, shape, dimensions, weight, gloss_measured, grain_size_estimated, provenance, description, image_url, historical_significance) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            for (const artifact of artifacts) {
                stmt.run(artifact);
            }
            stmt.free();
            logger.info(`插入 ${artifacts.length} 条古代锡器数据`);
        }

        const recipeCount = this.db.exec('SELECT COUNT(*) as cnt FROM process_recipes')[0]?.values[0]?.[0] || 0;
        if (recipeCount === 0) {
            logger.info('插入工艺配方种子数据...');
            const recipes = [
                ['商代粗锡鼎工艺', '商代晚期铸造青铜鼎的锡料处理工艺，慢冷获得粗大晶粒以提高韧性', 300, 2, 'vessel', 12.5, 75.0, 90.0, '鼎形器', '商代晚期', 0.85],
                ['春秋锡剑镀覆工艺', '春秋时期用于宝剑表面镀锡的工艺，快冷获得细晶高光泽表面', 320, 20, 'cup', 5.0, 80.0, 85.0, '剑形器', '春秋晚期', 0.92],
                ['汉代温酒器精铸', '西汉时期铸造锡制温酒器的标准工艺', 280, 5, 'cup', 8.5, 65.0, 88.0, '杯形器', '西汉', 0.88],
                ['唐代茶具失蜡法', '唐代宫廷茶具采用的失蜡铸造工艺，控制冷却获得细腻质感', 290, 8, 'bowl', 7.0, 60.0, 82.0, '碗形器', '唐代中期', 0.80],
                ['宋代酒注快铸', '宋代民间快速铸造锡酒注的工艺，流动性优先', 310, 10, 'cup', 6.5, 55.0, 78.0, '瓶形器', '北宋', 0.75]
            ];
            
            const stmt2 = this.db.prepare('INSERT INTO process_recipes (name, description, temperature, cooling_rate, mold_type, target_grain_size, target_gloss, target_integrity, artifact_type, historical_period, success_rate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            for (const recipe of recipes) {
                stmt2.run(recipe);
            }
            stmt2.free();
            logger.info(`插入 ${recipes.length} 条工艺配方数据`);
        }
    }

    run(sql, params = []) {
        logger.debug(`执行SQL: ${sql}`, { params });
        return this.db.run(sql, params);
    }

    exec(sql) {
        logger.debug(`执行SQL查询: ${sql}`);
        return this.db.exec(sql);
    }

    prepare(sql) {
        return this.db.prepare(sql);
    }

    query(sql, params = []) {
        logger.debug(`查询SQL: ${sql}`, { params });
        const result = this.db.exec(sql, params);
        if (result.length === 0) return [];
        
        const cols = result[0].columns;
        return result[0].values.map(v => {
            const obj = {};
            cols.forEach((c, i) => obj[c] = v[i]);
            return obj;
        });
    }

    queryOne(sql, params = []) {
        const rows = this.query(sql, params);
        return rows.length > 0 ? rows[0] : null;
    }

    getLastInsertId(tableName) {
        const result = this.db.exec(`SELECT * FROM ${tableName} ORDER BY id DESC LIMIT 1`);
        if (result.length > 0 && result[0].values.length > 0) {
            return result[0].values[0][0];
        }
        return null;
    }

    save() {
        try {
            const data = this.db.export();
            const buf = Buffer.from(data);
            const dbDir = path.dirname(config.database.path);
            if (!fs.existsSync(dbDir)) {
                fs.mkdirSync(dbDir, { recursive: true });
            }
            fs.writeFileSync(config.database.path, buf);
            logger.debug('数据库已持久化到磁盘');
        } catch (e) {
            logger.error('数据库保存失败', { error: e.message });
            throw e;
        }
    }

    backup() {
        try {
            const backupDir = config.database.backupPath;
            if (!fs.existsSync(backupDir)) {
                fs.mkdirSync(backupDir, { recursive: true });
            }
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const backupPath = path.join(backupDir, `casting-${timestamp}.db`);
            const data = this.db.export();
            fs.writeFileSync(backupPath, Buffer.from(data));
            logger.info(`数据库备份完成: ${backupPath}`);
            return backupPath;
        } catch (e) {
            logger.error('数据库备份失败', { error: e.message });
            throw e;
        }
    }

    close() {
        if (this.db) {
            this.save();
            this.db.close();
            this.initialized = false;
            logger.info('数据库连接已关闭');
        }
    }
}

module.exports = new Database();
