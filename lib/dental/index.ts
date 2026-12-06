export {
  NUMBERING_SYSTEMS,
  toLabel,
  isPermanentFdi,
  isPrimaryFdi,
  type NumberingSystem,
} from './numbering'

export {
  LOWER_LEFT,
  LOWER_RIGHT,
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  SURFACE_KEYS,
  UPPER_LEFT,
  UPPER_RIGHT,
  getArch,
  getMesialSide,
  getQuadrant,
  getSide,
  getSurfaceNameKey,
  getSurfaceNaming,
  getToothClass,
  getToothNameKey,
  isAnterior,
  type SurfaceKey,
  type ToothArch,
  type ToothClass,
  type ToothQuadrant,
  type ToothSide,
} from './teeth'

export {
  computeDmft,
  getDmftCategory,
  getDmftStatus,
  getDmftStatusForConditions,
  type ComputeDmftOptions,
  type DmftCategory,
  type DmftIndex,
  type DmftQuadrantCounts,
  type DmftStatus,
  type DmftToothState,
} from './dmft'

export {
  CONDITION_PRIORITY,
  aggregateToothStates,
  computeChartSummary,
  getCurrentEntry,
  getEntrySurfaces,
  orderConditions,
  type ChartEntryLike,
  type ChartSummary,
  type ToothState,
} from './chart-summary'
