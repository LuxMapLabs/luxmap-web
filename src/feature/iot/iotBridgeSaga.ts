import { all, call, put, takeEvery, takeLatest } from 'redux-saga/effects'
import type { PayloadAction } from '@reduxjs/toolkit'
import { toast } from 'sonner'
import iotAPI from './iotAPI'
import { communeAPI } from '../communes/communeAPI'
import { assetAPI } from '../assets/assetAPI'
import { fetchAllPages } from '../assets/fetchAllPages'
import { apiErrorMessage, nodeDeleteErrorMessage } from '../../utils/iot/apiError'
import { saveWorkbookFile } from '../../utils/assets/workbookStyler'
import { styleIotNodeWorkbook } from '../../utils/iot/nodeWorkbookStyler'
import type {
  IotGatewayCredential,
  IotServerStatus,
  RegisterServerRequest,
  ServerLocationRequest,
} from '../../types/iot/servers'
import type {
  IotNodeImportResult,
  IotNodeStatusPagedResult,
  RegisterNodeRequest,
  RegisteredNode,
  UpdateNodeRequest,
} from '../../types/iot/nodes'
import type { CommuneItemPagedResult } from '../../types/admin/communes'
import type { CabinetListItem, CabinetListItemPagedResult } from '../../types/assets/cabinets'
import type { FeederListItemPagedResult } from '../../types/assets/feeders'
import {
  fetchBridgeRequest,
  pollBridgeRequest,
  fetchServersSuccess,
  fetchServersFailure,
  fetchNodesSuccess,
  fetchNodesFailure,
  fetchCommunesSuccess,
  fetchCommunesFailure,
  fetchNodeAssetsRequest,
  fetchNodeAssetsSuccess,
  fetchNodeAssetsFailure,
  fetchCommuneCabinetsRequest,
  fetchCommuneCabinetsSuccess,
  fetchCommuneCabinetsFailure,
  registerServerRequest,
  updateServerLocationRequest,
  serverSubmitSuccess,
  serverSubmitFailure,
  registerNodeRequest,
  nodeSubmitSuccess,
  nodeSubmitFailure,
  updateNodeRequest,
  updateNodeSuccess,
  updateNodeFailure,
  detachNodeFeederRequest,
  detachNodeFeederSuccess,
  detachNodeFeederFailure,
  deleteNodeRequest,
  deleteNodeSuccess,
  deleteNodeFailure,
  deleteServerRequest,
  deleteServerSuccess,
  deleteServerFailure,
  importNodesRequest,
  importNodesSuccess,
  importNodesFailure,
  downloadNodeTemplateRequest,
  downloadNodeTemplateDone,
  exportNodesRequest,
  exportNodesDone,
  issueServerCredentialRequest,
  viewServerCredentialRequest,
  revokeServerCredentialRequest,
  serverCredentialSuccess,
  serverCredentialRevoked,
  serverCredentialFailure,
} from './iotBridgeSlice'

const PAGE_SIZE_200 = { page: 1, page_size: 200 }

// ---- 1. Fetch Bridge workers ----
function* handleFetchServers() {
  try {
    const servers: IotServerStatus[] = yield call(iotAPI.getServers)
    yield put(fetchServersSuccess(servers))
  } catch (err: unknown) {
    yield put(fetchServersFailure(apiErrorMessage(err, 'Không đọc được danh sách server IoT.')))
  }
}

function* handleFetchNodes() {
  try {
    const result: IotNodeStatusPagedResult = yield call(iotAPI.getNodes, PAGE_SIZE_200)
    yield put(fetchNodesSuccess(result.items || []))
  } catch (err: unknown) {
    yield put(fetchNodesFailure(apiErrorMessage(err, 'Không đọc được danh sách node IoT.')))
  }
}

function* handleFetchCommunes() {
  try {
    const result: CommuneItemPagedResult = yield call(communeAPI.getCommunes, PAGE_SIZE_200)
    yield put(fetchCommunesSuccess(result.items || []))
  } catch {
    yield put(fetchCommunesFailure())
  }
}

function* handleFetchBridge() {
  yield all([
    call(handleFetchServers),
    call(handleFetchNodes),
    call(handleFetchCommunes),
  ])
}

// Hỏi định kỳ: lỗi mạng thoáng qua không hiện lỗi, giữ dữ liệu cũ tới lần sau
function* handlePollBridge() {
  yield all([
    call(function* () {
      try {
        const servers: IotServerStatus[] = yield call(iotAPI.getServers)
        yield put(fetchServersSuccess(servers))
      } catch {
        // bỏ qua
      }
    }),
    call(function* () {
      try {
        const result: IotNodeStatusPagedResult = yield call(iotAPI.getNodes, PAGE_SIZE_200)
        yield put(fetchNodesSuccess(result.items || []))
      } catch {
        // bỏ qua
      }
    }),
  ])
}

// ---- 2. Fetch Node Assets worker ----
function* handleFetchNodeAssets() {
  try {
    const [cab, fdr]: [CabinetListItemPagedResult, FeederListItemPagedResult] = yield all([
      call(assetAPI.getCabinets, PAGE_SIZE_200),
      call(assetAPI.getFeeders, PAGE_SIZE_200),
    ])
    yield put(
      fetchNodeAssetsSuccess({
        cabinets: cab.items || [],
        feeders: fdr.items || [],
      })
    )
  } catch (err: unknown) {
    yield put(fetchNodeAssetsFailure(apiErrorMessage(err, 'Không đọc được danh sách tủ điện / mạch.')))
  }
}

// ---- 3. Tủ điện theo xã ----
// Lỗi không toast: popup tự ghi một dòng, việc đăng ký server không phụ thuộc danh sách này.
function* handleFetchCommuneCabinets(action: PayloadAction<string>) {
  try {
    const cabinets: CabinetListItem[] = yield* fetchAllPages<CabinetListItem>((params) =>
      assetAPI.getCabinets({ ...params, commune_id: [action.payload] })
    )
    yield put(fetchCommuneCabinetsSuccess(cabinets))
  } catch {
    yield put(fetchCommuneCabinetsFailure())
  }
}

// ---- 4. Server Submit workers ----
function* handleRegisterServer(action: PayloadAction<RegisterServerRequest>) {
  try {
    yield call(iotAPI.registerServer, action.payload)
    yield put(serverSubmitSuccess())
    toast.success('Đã đăng ký server IoT')
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    yield put(serverSubmitFailure(apiErrorMessage(err, 'Không đăng ký được server.')))
  }
}

function* handleUpdateServerLocation(
  action: PayloadAction<{ serverId: string; body: ServerLocationRequest }>
) {
  try {
    yield call(iotAPI.updateServerLocation, action.payload.serverId, action.payload.body)
    yield put(serverSubmitSuccess())
    toast.success('Đã cập nhật vị trí server')
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    yield put(serverSubmitFailure(apiErrorMessage(err, 'Không cập nhật được vị trí server.')))
  }
}

// ---- 4. Node Submit worker ----
function* handleRegisterNode(action: PayloadAction<RegisterNodeRequest>) {
  try {
    const node: RegisteredNode = yield call(iotAPI.registerNode, action.payload)
    yield put(nodeSubmitSuccess(node))
    toast.success(`Đã đăng ký ${node.node_id || ''} (server ${node.server_id || ''})`)
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    yield put(nodeSubmitFailure(apiErrorMessage(err, 'Không đăng ký được node IoT.')))
  }
}

function* handleUpdateNode(
  action: PayloadAction<{ nodeId: string; body: UpdateNodeRequest }>
) {
  const { nodeId, body } = action.payload
  try {
    yield call(iotAPI.updateNode, nodeId, body)
    yield put(updateNodeSuccess())
    toast.success(`Đã cập nhật node ${nodeId}`)
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    yield put(updateNodeFailure(apiErrorMessage(err, 'Không cập nhật được node IoT.')))
  }
}

function* handleDetachNodeFeeder(action: PayloadAction<string>) {
  const nodeId = action.payload
  try {
    yield call(iotAPI.detachNodeFeeder, nodeId)
    yield put(detachNodeFeederSuccess())
    toast.success(`Đã gỡ node ${nodeId} khỏi mạch`)
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    yield put(detachNodeFeederFailure(apiErrorMessage(err, 'Không gỡ được node khỏi mạch.')))
  }
}

function* handleDeleteNode(action: PayloadAction<string>) {
  const nodeId = action.payload
  try {
    yield call(iotAPI.deleteNode, nodeId)
    yield put(deleteNodeSuccess())
    toast.success(`Đã xoá node ${nodeId}`)
    yield put(fetchBridgeRequest())
    yield put(fetchNodeAssetsRequest())
  } catch (err: unknown) {
    yield put(deleteNodeFailure(nodeDeleteErrorMessage(err, 'Không xoá được node IoT.')))
  }
}

function* handleDeleteServer(action: PayloadAction<string>) {
  const serverId = action.payload
  try {
    yield call(iotAPI.deleteServer, serverId)
    yield put(deleteServerSuccess())
    toast.success(`Đã xoá server ${serverId}`)
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    yield put(deleteServerFailure(apiErrorMessage(err, 'Không xoá được server IoT.')))
  }
}

function* handleImportNodes(action: PayloadAction<File>) {
  try {
    const result: IotNodeImportResult = yield call(iotAPI.importNodes, action.payload)
    yield put(importNodesSuccess(result))
    const created = result.created ?? 0
    const existing = result.existing ?? 0
    const failed = result.failed ?? 0
    if (failed > 0) {
      toast.warning(`Đã tạo ${created}, có sẵn ${existing}, lỗi ${failed} node`)
    } else {
      toast.success(`Đã tạo ${created} node, có sẵn ${existing}`)
    }
    if (created > 0) {
      yield put(fetchBridgeRequest())
    }
  } catch (err: unknown) {
    yield put(importNodesFailure(apiErrorMessage(err, 'Không nhập được file node IoT.')))
  }
}

function* handleDownloadNodeTemplate() {
  try {
    const template: ArrayBuffer = yield call(iotAPI.getNodeImportTemplate)
    const styled: ArrayBuffer = yield call(styleIotNodeWorkbook, template)
    yield call(saveWorkbookFile, styled, 'Mau-nhap-node-iot.xlsx')
    yield put(downloadNodeTemplateDone())
    toast.success('Đã tải file mẫu')
  } catch (err: unknown) {
    toast.error(apiErrorMessage(err, 'Không tải được file mẫu.'))
    yield put(downloadNodeTemplateDone())
  }
}

function* handleExportNodes(action: PayloadAction<string[]>) {
  try {
    const raw: ArrayBuffer = yield call(iotAPI.exportNodes, action.payload)
    let file = raw
    try {
      file = yield call(styleIotNodeWorkbook, raw)
    } catch (err: unknown) {
      console.error('Không tân trang được file node IoT, lưu file gốc:', err)
    }
    // sv-SE cho ngày dạng YYYY-MM-DD theo giờ máy
    const fileName = `Node-IoT-${new Date().toLocaleDateString('sv-SE')}.xlsx`
    yield call(saveWorkbookFile, file, fileName)
    toast.success(`Đã tải ${fileName}`)
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status
    if (status === 413) {
      toast.error('Có quá 5000 node để xuất trong một file.')
    } else if (status === 403) {
      toast.error('Tài khoản không có quyền xuất node của xã này.')
    } else {
      toast.error('Không xuất được danh sách node IoT. Vui lòng thử lại.')
    }
  } finally {
    yield put(exportNodesDone())
  }
}

// ---- 5. Key MQTT theo server ----
function* handleIssueServerCredential(action: PayloadAction<string>) {
  const serverId = action.payload
  try {
    const credential: IotGatewayCredential = yield call(
      iotAPI.issueServerCredential,
      serverId
    )
    yield put(serverCredentialSuccess(credential))
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    const message = apiErrorMessage(err, 'Không cấp được key MQTT.')
    yield put(serverCredentialFailure(message))
    toast.error(message)
  }
}

function* handleViewServerCredential(action: PayloadAction<string>) {
  const serverId = action.payload
  try {
    const credential: IotGatewayCredential = yield call(
      iotAPI.getServerCredential,
      serverId
    )
    yield put(serverCredentialSuccess(credential))
  } catch (err: unknown) {
    const message = apiErrorMessage(err, 'Không xem được key MQTT.')
    yield put(serverCredentialFailure(message))
    toast.error(message)
  }
}

function* handleRevokeServerCredential(action: PayloadAction<string>) {
  const serverId = action.payload
  try {
    yield call(iotAPI.revokeServerCredential, serverId)
    yield put(serverCredentialRevoked())
    toast.success(`Đã thu hồi key của ${serverId}`)
    yield put(fetchBridgeRequest())
  } catch (err: unknown) {
    const message = apiErrorMessage(err, 'Không thu hồi được key MQTT.')
    yield put(serverCredentialFailure(message))
    toast.error(message)
  }
}

// takeLatest cho các fetch để huỷ request cũ khi chuyển màn / đổi server;
// takeEvery cho các thao tác ghi để không huỷ saga đang chạy làm mất response (ví dụ mật khẩu vừa cấp)
export function* iotBridgeSaga() {
  yield all([
    takeLatest(fetchBridgeRequest.type, handleFetchBridge),
    takeLatest(pollBridgeRequest.type, handlePollBridge),
    takeLatest(fetchNodeAssetsRequest.type, handleFetchNodeAssets),
    takeLatest(fetchCommuneCabinetsRequest.type, handleFetchCommuneCabinets),
    takeEvery(registerServerRequest.type, handleRegisterServer),
    takeEvery(updateServerLocationRequest.type, handleUpdateServerLocation),
    takeEvery(registerNodeRequest.type, handleRegisterNode),
    takeEvery(updateNodeRequest.type, handleUpdateNode),
    takeEvery(detachNodeFeederRequest.type, handleDetachNodeFeeder),
    takeEvery(deleteNodeRequest.type, handleDeleteNode),
    takeEvery(deleteServerRequest.type, handleDeleteServer),
    takeEvery(importNodesRequest.type, handleImportNodes),
    takeEvery(downloadNodeTemplateRequest.type, handleDownloadNodeTemplate),
    takeLatest(exportNodesRequest.type, handleExportNodes),
    takeEvery(issueServerCredentialRequest.type, handleIssueServerCredential),
    takeEvery(viewServerCredentialRequest.type, handleViewServerCredential),
    takeEvery(revokeServerCredentialRequest.type, handleRevokeServerCredential),
  ])
}

export default iotBridgeSaga
