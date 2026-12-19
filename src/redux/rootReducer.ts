import { combineReducers } from '@reduxjs/toolkit'
import authReducer from '../feature/auth/authSlice'
import assetReducer from '../feature/assets/assetSlice'
import workScheduleReducer from '../feature/work-schedule/workScheduleSlice'
import adminUserReducer from '../feature/users/userSlice'
import adminCommuneReducer from '../feature/communes/communeSlice'
import mapReducer from '../feature/map/mapSlice'
import citizenReportReducer from '../feature/citizen-report/citizenReportSlice'
import citizenReportsReducer from '../feature/citizen-reports/citizenReportsSlice'
import notificationsReducer from '../feature/notifications/notificationsSlice'
import qrCodeReducer from '../feature/qr-code/qrCodeSlice'
import dashboardReducer from '../feature/dashboard/dashboardSlice'
import settingsReducer from '../feature/settings/settingsSlice'
import adminSystemReducer from '../feature/adminSystem/adminSystemSlice'
import adminArtifactVersionReducer from '../feature/adminArtifactVersions/artifactVersionSlice'
import passwordReducer from '../feature/password/passwordSlice'
import avatarReducer from '../feature/avatar/avatarSlice'
import superiorDashboardReducer from '../feature/dashboard/superiorDashboardSlice'
import reportsReducer from '../feature/reports/reportsSlice'
import iotBridgeReducer from '../feature/iot/iotBridgeSlice'
import iotMonitorReducer from '../feature/iot/iotMonitorSlice'
import inspectionReportReducer from '../feature/iot/inspectionReportSlice'
import faultReducer from '../feature/faults/faultSlice'
import assetImportReducer from '../feature/assetImport/importSlice'

const rootReducer = combineReducers({
    auth: authReducer,
    assets: assetReducer,
    workSchedule: workScheduleReducer,
    adminUsers: adminUserReducer,
    adminCommunes: adminCommuneReducer,
    map: mapReducer,
    citizenReport: citizenReportReducer,
    citizenReports: citizenReportsReducer,
    notifications: notificationsReducer,
    qrCode: qrCodeReducer,
    dashboard: dashboardReducer,
    settings: settingsReducer,
    adminSystem: adminSystemReducer,
    adminArtifactVersions: adminArtifactVersionReducer,
    password: passwordReducer,
    avatar: avatarReducer,
    superiorDashboard: superiorDashboardReducer,
    reports: reportsReducer,
    iotBridge: iotBridgeReducer,
    iotMonitor: iotMonitorReducer,
    inspectionReports: inspectionReportReducer,
    faults: faultReducer,
    assetImport: assetImportReducer,
})

export type RootState = ReturnType<typeof rootReducer>
export default rootReducer
