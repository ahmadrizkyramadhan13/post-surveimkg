export type UserRole = "USER" | "ADMIN";

export type SurveyStatus = "DRAFT" | "PROCESSED" | "REVISION" | "VERIFIED";

export type ReportType = "pelaksanaan" | "teknis" | "lengkap";

export interface PreSurveyPersonnel {
  name: string;
  nip: string | null;
  institution: string;
  roleInTeam?: string;
}

export interface PreSurveyTicketItem {
  ticketCode: string;
  surveyCode: string;
  title: string;
  province: string;
  city: string;
  district: string;
  locationDetail: string;
  locationName: string;
  latitude: number;
  longitude: number;
  plannedDeparture: string | null;
  plannedReturn: string | null;
  personnel: PreSurveyPersonnel[];
  teamSummary: string;
  source: "sync" | "db_prasurvei" | "fallback_catalog";
}

export interface AuthUser {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: UserRole;
  unitKerja: string;
}

export interface PhotoItem {
  id: number;
  photoUrl: string;
  caption: string;
  fileSizeByte: number;
  mimeType: string;
  sortOrder: number;
}

export interface TimeSeriesPoint {
  timestamp: string;
  timestampRaw?: string;
  standardValue: number;
  sensorValue: number;
  standard_value: number;
  sensor_value: number;
}

export interface BlandAltmanPoint {
  mean: number;
  diff: number;
  timestamp?: string;
}

export interface TopSampleRow {
  no: number;
  timestamp: string;
  timestampRaw?: string;
  standardValue: number;
  sensorValue: number;
  standard_value: number;
  sensor_value: number;
  diff: number;
}

export interface TelemetryChartPayload {
  timeSeries: TimeSeriesPoint[];
  blandAltman: BlandAltmanPoint[];
  topSamples: TopSampleRow[];
}

export interface DatasetItem {
  id: number;
  surveyId?: number;
  parameterId: number;
  parameterCode: string;
  parameterName: string;
  unit: string;
  equipmentCode: string | null;
  instrumentName: string | null;
  standardName?: string;
  originalFileName: string;
  rawFileUrl: string;
  fileSizeByte: number;
  sha256Checksum: string;
  rowCount: number;
  droppedRowCount: number;
  isConstantSeries: boolean;
  pearsonR: number | null;
  mae?: number;
  maeValue: number;
  rmse?: number;
  rmseValue: number;
  meanBias?: number;
  baMeanBias: number;
  stdDevDiff?: number;
  baSdDiff: number;
  loaUpper?: number;
  baUpperLoa: number;
  loaLower?: number;
  baLowerLoa: number;
  chartPayload?: TelemetryChartPayload;
  timeSeries?: TimeSeriesPoint[];
  blandAltman?: BlandAltmanPoint[];
  topSamples?: TopSampleRow[];
  processedAtWib: string;
}

export interface SurveyItem {
  id: number;
  surveyCode: string;
  title: string;
  province: string | null;
  city: string | null;
  district: string | null;
  locationDetail: string | null;
  locationName: string;
  stationCode: string | null;
  latitude: number;
  longitude: number;
  plannedDeparture: string | null;
  plannedReturn: string | null;
  plannedDepartureWib: string;
  plannedReturnWib: string;
  actualDeparture: string;
  actualReturn: string;
  actualDepartureWib: string;
  actualReturnWib: string;
  actualDepartureDateWib: string;
  actualReturnDateWib: string;
  actualDepartureTimeWib: string;
  actualReturnTimeWib: string;
  durationDays: number;
  teamSummary: string;
  fieldNotes: string | null;
  status: SurveyStatus;
  pdfReportUrl: string | null;
  pdfGeneratedAt: string | null;
  pdfGeneratedAtWib: string;
  reportPdfPath?: string | null;
  reportGeneratedAt?: string | null;
  revisionNote: string | null;
  verificationNote: string | null;
  createdById: number;
  verifiedById: number | null;
  verifiedAt: string | null;
  verifiedAtWib: string;
  createdBy: {
    id: number;
    name: string;
    nip: string;
    role: UserRole;
  };
  verifiedBy: {
    id: number;
    name: string;
    nip: string;
    role: UserRole;
  } | null;
  photos: PhotoItem[];
  datasets: DatasetItem[];
}

export interface StationItem {
  id: number;
  stationCode: string;
  stationName: string;
  latitude: number;
  longitude: number;
  address: string | null;
  isActive?: boolean;
}

export interface ParameterItem {
  id: number;
  parameterCode: string;
  parameterName: string;
  unit: string;
  description: string | null;
  isActive?: boolean;
}

export interface KpiCounts {
  PROCESSED: number;
  DRAFT: number;
  REVISION: number;
  VERIFIED: number;
  TOTAL: number;
}

export interface AuditLogItem {
  id: number;
  actorId: number;
  action: string;
  entity: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ipAddress: string | null;
  at: string;
  atWib: string;
  actor: {
    id: number;
    name: string;
    nip: string;
    role: UserRole;
  };
  survey: {
    id: number;
    surveyCode: string;
    title: string;
    status: SurveyStatus;
  } | null;
}
