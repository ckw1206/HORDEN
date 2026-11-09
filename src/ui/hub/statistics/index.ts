// `ui/hub/statistics` module barrel (`10` §4.1). The Statistics screen (N6, `08` §4.4).
export { StatisticsScreen } from "./statistics-screen";
export type { StatisticsScreenProps } from "./statistics-screen";
export { buildStatisticsRows, formatDurationHms, NO_VALUE } from "./statistics-view";
export type { StatisticsRowView } from "./statistics-view";
export { STATISTICS_CATALOG, statisticsStrings } from "./statistics-strings";
export { STATISTICS_CSS } from "./statistics-css";
