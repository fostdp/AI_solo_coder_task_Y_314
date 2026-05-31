(function() {
const { MaterialProperties } = window;

class SolidificationModule {
    constructor(props) {
        this.props = props;
    }

    generateCoolingHistory(pourTemp, coolingRate) {
        const solidusTemp = this.props.meltingPoint - 5;
        const totalTime = (pourTemp - solidusTemp) / coolingRate;
        const steps = 30;
        const dt = totalTime / steps;
        const history = [];
        for (let i = 0; i <= steps; i++) {
            const time = dt * i;
            const temp = i === 0 ? pourTemp : Math.max(solidusTemp, pourTemp - coolingRate * time);
            const liquidFrac = temp > this.props.meltingPoint ? 1.0
                : temp > solidusTemp ? (temp - solidusTemp) / (this.props.meltingPoint - solidusTemp)
                : 0;
            const solidFrac = 1 - liquidFrac;
            history.push({
                time: Math.round(time * 10) / 10,
                temp: Math.round(temp * 10) / 10,
                coolingRate,
                solidFrac: Math.round(solidFrac * 1000) / 1000,
                liquidFrac: Math.round(liquidFrac * 1000) / 1000,
                isMushy: temp <= this.props.meltingPoint && temp > solidusTemp,
                isSolid: temp <= solidusTemp
            });
        }
        for (let t = this.props.meltingPoint; t >= solidusTemp; t -= 0.5) {
            if (!history.find(h => Math.abs(h.temp - t) < 0.3)) {
                const time = (pourTemp - t) / coolingRate;
                const liquidFrac = (t - solidusTemp) / (this.props.meltingPoint - solidusTemp);
                history.push({
                    time: Math.round(time * 10) / 10,
                    temp: Math.round(t * 10) / 10,
                    coolingRate,
                    solidFrac: Math.round((1 - liquidFrac) * 1000) / 1000,
                    liquidFrac: Math.round(liquidFrac * 1000) / 1000,
                    isMushy: true,
                    isSolid: false
                });
            }
        }
        history.sort((a, b) => a.time - b.time);
        return history;
    }

    calculate(pourTemp, coolingRate, coolingHistory) {
        const superHeat = pourTemp - this.props.meltingPoint;
        const solidusTemp = this.props.meltingPoint - 5;
        const liquidusTemp = this.props.meltingPoint + 2;
        const freezingRange = liquidusTemp - solidusTemp;
        const timeToSolidus = (pourTemp - solidusTemp) / coolingRate;
        const localSolidificationTime = freezingRange / coolingRate;
        const totalSolidificationTime = timeToSolidus + localSolidificationTime;
        const shrinkage = this._calculateShrinkage(superHeat, coolingRate);
        const coolingCurve = coolingHistory.map(h => ({ time: h.time, temp: h.temp }));
        const solidFractionCurve = coolingHistory.map(h => ({ time: h.time, solidFrac: h.solidFrac }));
        return {
            superHeat,
            solidusTemp,
            liquidusTemp,
            freezingRange,
            timeToSolidus,
            localSolidificationTime,
            totalTime: Math.round(totalSolidificationTime * 10) / 10,
            coolingCurve,
            solidFractionCurve,
            shrinkage: Math.round(shrinkage * 1000) / 1000,
            coolingRate
        };
    }

    _calculateShrinkage(superHeat, coolingRate) {
        const baseShrinkage = this.props.volumetricShrinkage;
        const superHeatFactor = 1 + superHeat / 500;
        const coolingFactor = 1 + coolingRate / 40;
        return baseShrinkage * superHeatFactor * coolingFactor * 100;
    }
}

class GrainStructureModule {
    constructor(props) {
        this.props = props;
    }

    calculateFromCoolingHistory(coolingHistory, pourTemp) {
        const superHeat = pourTemp - this.props.meltingPoint;
        const coolingRate = coolingHistory[0]?.coolingRate || 5;
        const underCooling = Math.min(30, coolingRate * 2);
        const nucleationRate = this._calculateNucleationRate(underCooling, superHeat);
        const growthRate = this._calculateGrowthRate(coolingRate, underCooling);
        const primaryDAS = this._calculatePrimaryDAS(coolingRate);
        const secondaryDAS = this._calculateSecondaryDAS(coolingRate);
        const porosity = this._calculatePorosity(coolingRate, superHeat);
        const grainAspectRatio = 1 + coolingRate * 0.05;

        const coolingGrainMap = coolingHistory.map(h => {
            let grainAtStep;
            if (h.liquidFrac >= 1.0) {
                grainAtStep = null;
            } else if (h.isMushy) {
                const localUnderCooling = this.props.meltingPoint - h.temp;
                grainAtStep = this._grainAtUnderCooling(localUnderCooling, superHeat);
            } else {
                grainAtStep = this._finalGrainSize(coolingRate, superHeat);
            }
            return {
                time: h.time,
                temp: h.temp,
                solidFrac: h.solidFrac,
                grainSize: grainAtStep !== null ? Math.round(grainAtStep * 100) / 100 : null
            };
        });

        const austeniteGrainSize = this._finalGrainSize(coolingRate, superHeat);
        return {
            underCooling,
            nucleationRate: Math.round(nucleationRate * 100) / 100,
            growthRate: Math.round(growthRate * 1000) / 1000,
            austeniteGrainSize: Math.round(austeniteGrainSize * 100) / 100,
            primaryDAS: Math.round(primaryDAS * 10) / 10,
            secondaryDAS: Math.round(secondaryDAS * 10) / 10,
            porosity: Math.round(porosity * 10) / 10,
            grainAspectRatio: Math.round(grainAspectRatio * 100) / 100,
            coolingRateSensitivity: this._calculateCoolingSensitivity(coolingRate),
            coolingGrainMap
        };
    }

    _grainAtUnderCooling(underCooling, superHeat) {
        const effectiveRate = Math.max(0.5, underCooling / 2);
        return this._finalGrainSize(effectiveRate, superHeat);
    }

    _finalGrainSize(coolingRate, superHeat) {
        const baseGrain = 8;
        const coolingFactor = Math.pow(coolingRate / 5, 0.4);
        const superHeatFactor = 1 + superHeat / 500;
        return Math.max(1, baseGrain / coolingFactor * superHeatFactor);
    }

    _calculateNucleationRate(underCooling, superHeat) {
        const baseNucleation = 1e6 * Math.pow(underCooling, 2);
        const superHeatInhibition = Math.max(0.1, 1 - superHeat / 200);
        return baseNucleation * superHeatInhibition / 1e6;
    }

    _calculateGrowthRate(coolingRate, underCooling) {
        return 0.001 * Math.pow(underCooling, 1.5) * (1 + coolingRate * 0.02);
    }

    _calculatePrimaryDAS(coolingRate) {
        return 15 + 30 * Math.pow(coolingRate, -0.35);
    }

    _calculateSecondaryDAS(coolingRate) {
        return 8 + 15 * Math.pow(coolingRate, -0.4);
    }

    _calculatePorosity(coolingRate, superHeat) {
        const shrinkagePorosity = Math.max(0, (coolingRate - 8) * 0.8);
        const gasPorosity = Math.max(0, (superHeat - 50) * 0.05);
        return shrinkagePorosity + gasPorosity;
    }

    _calculateCoolingSensitivity(coolingRate) {
        return Math.pow(coolingRate / 10, 0.6);
    }
}

class FluidityModule {
    constructor(props) {
        this.props = props;
    }

    calculate(pourTemp, coolingRate, moldType) {
        const superHeat = pourTemp - this.props.meltingPoint;
        const viscosity = this._calculateViscosity(pourTemp);
        const fluidityIndex = this._calculateFluidityIndex(viscosity, superHeat);
        const moldResistance = this._getMoldResistance(moldType);
        const criticalTemp = this._calculateCriticalTemp(moldType);
        const maxFillLevel = this._calculateMaxFillLevel(
            pourTemp, coolingRate, moldResistance, criticalTemp);
        const fillingTime = this._estimateFillingTime(moldType, fluidityIndex);
        return {
            superHeat,
            viscosity: Math.round(viscosity * 1000) / 1000,
            fluidityIndex: Math.round(fluidityIndex * 10) / 10,
            moldResistance,
            criticalTemp: Math.round(criticalTemp * 10) / 10,
            maxFillLevel: Math.round(maxFillLevel * 100) / 100,
            fillingTime: Math.round(fillingTime * 10) / 10,
            moldType
        };
    }

    _calculateViscosity(pourTemp) {
        const deltaT = pourTemp - this.props.meltingPoint;
        const baseViscosity = 0.002;
        return deltaT > 0 ? baseViscosity * Math.exp(-deltaT / 80) : baseViscosity * 2;
    }

    _calculateFluidityIndex(viscosity, superHeat) {
        const baseFlowLength = 1000 / (viscosity * (1 + superHeat / 100));
        return Math.min(100, baseFlowLength / 10);
    }

    _getMoldResistance(moldType) {
        const resistances = { 'vessel': 1.3, 'cup': 1.1, 'bowl': 1.0, 'plate': 0.9 };
        return resistances[moldType] || 1.0;
    }

    _calculateCriticalTemp(moldType) {
        const moldComplexity = { 'vessel': 35, 'cup': 25, 'bowl': 20, 'plate': 15 };
        return this.props.meltingPoint - (moldComplexity[moldType] || 20);
    }

    _calculateMaxFillLevel(pourTemp, coolingRate, moldResistance, criticalTemp) {
        const effectiveSuperheat = pourTemp - criticalTemp;
        if (effectiveSuperheat <= 0) return 0.3;
        const fillPotential = effectiveSuperheat / 100;
        const coolingPenalty = 1 - (coolingRate / 50);
        const rawFill = 0.3 + fillPotential * 0.7 * Math.min(1, coolingPenalty) / moldResistance;
        return Math.max(0.3, Math.min(1, rawFill));
    }

    _estimateFillingTime(moldType, fluidityIndex) {
        const baseTimes = { 'vessel': 4, 'cup': 2, 'bowl': 3, 'plate': 2.5 };
        return (baseTimes[moldType] || 3) * (100 / fluidityIndex);
    }
}

class SurfaceQualityModule {
    constructor(props) {
        this.props = props;
    }

    calculateFromCoolingHistory(coolingHistory, grainResult, pourTemp) {
        const coolingRate = coolingHistory[0]?.coolingRate || 5;
        const finalGrainSize = grainResult.austeniteGrainSize;
        const das = grainResult.primaryDAS;
        const oxideLayer = this._calculateOxideLayer(pourTemp);
        const microCracks = this._estimateMicroCracks(coolingRate, grainResult.porosity);

        const coolingGlossMap = coolingHistory.map(h => {
            if (h.liquidFrac >= 1.0) {
                return { time: h.time, temp: h.temp, gloss: null, reflectivity: null };
            }
            const grainAtStep = grainResult.coolingGrainMap.find(g => g.time === h.time)?.grainSize || finalGrainSize;
            const gloss = this._glossAtStep(grainAtStep, h.temp, h.solidFrac);
            const reflectivity = this._reflectivityAtStep(gloss, oxideLayer, h.temp);
            return {
                time: h.time,
                temp: h.temp,
                solidFrac: h.solidFrac,
                gloss: Math.round(gloss * 10) / 10,
                reflectivity: Math.round(reflectivity * 10) / 10
            };
        });

        const lastEntry = [...coolingGlossMap].reverse().find(e => e.gloss !== null);
        const gloss = lastEntry?.gloss || this._glossAtStep(finalGrainSize, pourTemp, 1);
        const roughness = this._calculateRoughness(finalGrainSize, das);
        const surfaceReflectivity = this._reflectivityAtStep(gloss, oxideLayer, coolingHistory[coolingHistory.length - 1]?.temp || this.props.meltingPoint);

        return {
            grainSize: finalGrainSize,
            coolingRate,
            gloss: Math.round(gloss * 10) / 10,
            roughness: Math.round(roughness * 100) / 100,
            oxideLayerThickness: Math.round(oxideLayer * 1000) / 1000,
            microCracks: Math.round(microCracks * 100) / 100,
            reflectivity: Math.round(surfaceReflectivity * 10) / 10,
            coolingGlossMap,
            coolingCorrelation: this._calculateCoolingGlossCorrelation(coolingRate, gloss)
        };
    }

    _glossAtStep(grainSize, temp, solidFrac) {
        const grainGloss = 30 + ((grainSize - 1) / 10) * 60;
        let tempMod = 0;
        if (temp > this.props.meltingPoint + 180) {
            tempMod = -(temp - this.props.meltingPoint - 180) * 0.2;
        } else if (temp < this.props.meltingPoint + 25) {
            tempMod = -(this.props.meltingPoint + 25 - temp) * 0.8;
        }
        const solidFracPenalty = (1 - solidFrac) * -20;
        const mushyPenalty = solidFrac < 0.3 ? -30 : 0;
        return Math.max(5, Math.min(100, grainGloss + tempMod + solidFracPenalty + mushyPenalty));
    }

    _reflectivityAtStep(gloss, oxideLayer, temp) {
        const baseReflectivity = gloss / 100;
        const oxideAttenuation = Math.max(0, 1 - oxideLayer * 100);
        const tempFactor = temp > this.props.meltingPoint ? 0.6 : 1.0;
        return baseReflectivity * oxideAttenuation * tempFactor * 100;
    }

    _calculateRoughness(grainSize, das) {
        return 0.5 + grainSize * 0.3 + das * 0.02;
    }

    _calculateOxideLayer(pourTemp) {
        const superHeat = pourTemp - this.props.meltingPoint;
        const baseOxide = 0.001;
        const tempFactor = Math.exp(superHeat / 150);
        return baseOxide * tempFactor;
    }

    _estimateMicroCracks(coolingRate, porosity) {
        const thermalStress = coolingRate * 0.15;
        const porosityEffect = porosity * 0.5;
        return Math.min(10, thermalStress + porosityEffect);
    }

    _calculateCoolingGlossCorrelation(coolingRate, gloss) {
        return {
            rate: coolingRate,
            gloss: gloss,
            correlation: -0.85 + (gloss / 100 * 0.3)
        };
    }
}

class AncientMetallurgyFramework {
    constructor(materialProperties) {
        this.props = materialProperties;
        this.modules = {
            solidification: new SolidificationModule(materialProperties),
            grainStructure: new GrainStructureModule(materialProperties),
            fluidity: new FluidityModule(materialProperties),
            surfaceQuality: new SurfaceQualityModule(materialProperties)
        };
        this.history = [];
    }

    simulate(processParams) {
        const { temperature, coolingRate, moldType } = processParams;
        const coolingHistory = this.modules.solidification.generateCoolingHistory(temperature, coolingRate);
        const solidification = this.modules.solidification.calculate(temperature, coolingRate, coolingHistory);
        const grainStructure = this.modules.grainStructure.calculateFromCoolingHistory(coolingHistory, temperature);
        const fluidity = this.modules.fluidity.calculate(temperature, coolingRate, moldType);
        const surfaceQuality = this.modules.surfaceQuality.calculateFromCoolingHistory(coolingHistory, grainStructure, temperature);
        const result = {
            processParams: { ...processParams, timestamp: Date.now() },
            coolingHistory,
            solidification,
            grainStructure,
            fluidity,
            surfaceQuality,
            overallQuality: null
        };
        result.overallQuality = this._calculateOverallQuality(result);
        this.history.push(result);
        return result;
    }

    _calculateOverallQuality(r) {
        const integrity = 100
            - Math.max(0, (r.solidification.coolingRate - 12) * 3)
            - Math.max(0, (this.props.meltingPoint + 30 - r.processParams.temperature) * 2);
        const integrityClamped = Math.max(5, Math.min(100, integrity));
        return {
            integrityScore: Math.round(integrityClamped * 10) / 10,
            fillLevel: r.fluidity.maxFillLevel * 100,
            qualityIndex: Math.round(
                (integrityClamped * 0.4 +
                r.surfaceQuality.gloss * 0.3 +
                r.fluidity.maxFillLevel * 100 * 0.3) / 10),
            castingSuccess: integrityClamped * r.fluidity.maxFillLevel > 0.5
        };
    }

    getLastResult() {
        return this.history.length > 0 ? this.history[this.history.length - 1] : null;
    }

    exportToDatabase() {
        const r = this.getLastResult();
        if (!r) return null;
        return {
            temperature: r.processParams.temperature,
            cooling_rate: r.processParams.coolingRate,
            mold_type: r.processParams.moldType,
            solidification_time: r.solidification.totalTime,
            solidus_temp: r.solidification.solidusTemp,
            cooling_curve_data: JSON.stringify(r.solidification.coolingCurve),
            grain_size: r.grainStructure.austeniteGrainSize,
            dendrite_arm_spacing: r.grainStructure.primaryDAS,
            secondary_das: r.grainStructure.secondaryDAS,
            nucleation_rate: r.grainStructure.nucleationRate,
            growth_rate: r.grainStructure.growthRate,
            fluidity_index: r.fluidity.fluidityIndex,
            viscosity: r.fluidity.viscosity,
            max_fill_level: r.fluidity.maxFillLevel,
            critical_fill_temp: r.fluidity.criticalTemp,
            gloss: r.surfaceQuality.gloss,
            roughness: r.surfaceQuality.roughness,
            oxide_thickness: r.surfaceQuality.oxideLayerThickness,
            shrinkage: r.solidification.shrinkage,
            porosity: r.grainStructure.porosity,
            integrity_score: r.overallQuality.integrityScore,
            quality_index: r.overallQuality.qualityIndex,
            reflectivity: r.surfaceQuality.reflectivity,
            cooling_gloss_map: JSON.stringify(r.surfaceQuality.coolingGlossMap),
            cooling_grain_map: JSON.stringify(r.grainStructure.coolingGrainMap)
        };
    }

    static importFromDatabase(record) {
        let coolingGlossMap = [];
        let coolingGrainMap = [];
        try { coolingGlossMap = JSON.parse(record.cooling_gloss_map || '[]'); } catch(e) {}
        try { coolingGrainMap = JSON.parse(record.cooling_grain_map || '[]'); } catch(e) {}
        return {
            processParams: {
                temperature: record.temperature,
                coolingRate: record.cooling_rate,
                moldType: record.mold_type
            },
            solidification: {
                totalTime: record.solidification_time,
                shrinkage: record.shrinkage
            },
            grainStructure: {
                austeniteGrainSize: record.grain_size,
                primaryDAS: record.dendrite_arm_spacing,
                secondaryDAS: record.secondary_das,
                nucleationRate: record.nucleation_rate,
                growthRate: record.growth_rate,
                porosity: record.porosity,
                coolingGrainMap
            },
            fluidity: {
                fluidityIndex: record.fluidity_index,
                viscosity: record.viscosity,
                maxFillLevel: record.max_fill_level,
                criticalTemp: record.critical_fill_temp
            },
            surfaceQuality: {
                gloss: record.gloss,
                roughness: record.roughness,
                oxideLayerThickness: record.oxide_thickness,
                reflectivity: record.reflectivity,
                coolingGlossMap
            }
        };
    }
}

window.AncientMetallurgyFramework = AncientMetallurgyFramework;
window.SolidificationModule = SolidificationModule;
window.GrainStructureModule = GrainStructureModule;
window.FluidityModule = FluidityModule;
window.SurfaceQualityModule = SurfaceQualityModule;

})();
