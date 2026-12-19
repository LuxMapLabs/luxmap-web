import { all, fork } from 'redux-saga/effects'
import authSaga from '../feature/auth/authSaga'
import assetSaga from '../feature/assets/assetSaga'
import adminUserSaga from '../feature/users/userSaga'
import adminCommuneSaga from '../feature/communes/communeSaga'
import mapSaga from '../feature/map/mapSaga'
import citizenReportSaga from '../feature/citizen-report/citizenReportSaga'
import { citizenReportsSaga } from '../feature/citizen-reports/citizenReportsSaga'
import notificationsSaga from '../feature/notifications/notificationsSaga'
import qrCodeSaga from '../feature/qr-code/qrCodeSaga'
import workScheduleSaga from '../feature/work-schedule/workScheduleSaga'
import dashboardSaga from '../feature/dashboard/dashboardSaga'
import settingsSaga from '../feature/settings/settingsSaga'
import adminSystemSaga from '../feature/adminSystem/adminSystemSaga'
import adminArtifactVersionSaga from '../feature/adminArtifactVersions/artifactVersionSaga'
import passwordSaga from '../feature/password/passwordSaga'
import avatarSaga from '../feature/avatar/avatarSaga'
import superiorDashboardSaga from '../feature/dashboard/superiorDashboardSaga'
import reportsSaga from '../feature/reports/reportsSaga'
import iotBridgeSaga from '../feature/iot/iotBridgeSaga'
import iotMonitorSaga from '../feature/iot/iotMonitorSaga'
import inspectionReportSaga from '../feature/iot/inspectionReportSaga'
import faultSaga from '../feature/faults/faultSaga'
import importSaga from '../feature/assetImport/importSaga'

export default function* rootSaga() {
    yield all([
        fork(authSaga),
        fork(assetSaga),
        fork(adminUserSaga),
        fork(adminCommuneSaga),
        fork(mapSaga),
        fork(citizenReportSaga),
        fork(citizenReportsSaga),
        fork(notificationsSaga),
        fork(qrCodeSaga),
        fork(workScheduleSaga),
        fork(dashboardSaga),
        fork(settingsSaga),
        fork(adminSystemSaga),
        fork(adminArtifactVersionSaga),
        fork(passwordSaga),
        fork(avatarSaga),
        fork(superiorDashboardSaga),
        fork(reportsSaga),
        fork(iotBridgeSaga),
        fork(iotMonitorSaga),
        fork(inspectionReportSaga),
        fork(faultSaga),
        fork(importSaga),
    ])
}
