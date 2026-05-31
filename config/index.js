const path = require('path');

module.exports = {
    server: {
        port: process.env.PORT || 3005,
        host: process.env.HOST || 'localhost'
    },
    database: {
        path: path.join(__dirname, '..', 'data', 'casting.db'),
        backupPath: path.join(__dirname, '..', 'data', 'backups')
    },
    materials: {
        tin: {
            name: 'Pure Tin (古代锡)',
            meltingPoint: 232,
            boilingPoint: 2602,
            densitySolid: 7.265,
            densityLiquid: 6.99,
            volumetricShrinkage: 0.0038,
            thermalConductivity: 67,
            specificHeat: 0.23,
            latentHeat: 59,
            viscosity: 0.002
        }
    },
    simulation: {
        defaultParams: {
            temperature: 280,
            coolingRate: 5,
            moldType: 'vessel'
        },
        animation: {
            pourSpeed: 0.35,
            coolSpeedMultiplier: 50,
            solidifySpeedBase: 0.4
        }
    },
    logging: {
        level: process.env.LOG_LEVEL || 'info',
        file: path.join(__dirname, '..', 'logs', 'app.log')
    }
};
