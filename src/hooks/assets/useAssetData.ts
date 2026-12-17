import { useState, useEffect, useMemo, useCallback } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'sonner'
import type { RootState } from '../../redux/rootReducer'
import {
  fetchAssetsRequest,
  createPolesBulkRequest,
  updatePoleRequest,
  deletePoleRequest,
  createCabinetsBulkRequest,
  updateCabinetRequest,
  deleteCabinetRequest,
  createFeederRequest,
  createFeedersBulkRequest,
  updateFeederRequest,
  deleteFeederRequest,
  createSegmentRequest,
  updateSegmentRequest,
  deleteSegmentRequest,
  drawSegmentRequest,
  createFixturesBulkRequest,
  retireFixtureRequest,
  updateFixtureRequest,
  createIotNodeRequest,
  updateIotNodeRequest,
  deleteIotNodeRequest,
  setIotNodeRelayRequest,
  issueIotNodeCredentialRequest,
} from '../../feature/assets/assetSlice'
import type { PoleListItem, CreatePoleRequest } from '../../types/assets/poles'
import { poleUpdateRequest } from '../../utils/assets/poleUpdateRequest'
import type { CabinetListItem, CreateCabinetRequest, UpdateCabinetRequest } from '../../types/assets/cabinets'
import type { SegmentListItem, CreateSegmentRequest, UpdateSegmentRequest } from '../../types/assets/segments'
import type { FeederListItem, CreateFeederRequest, UpdateFeederRequest } from '../../types/assets/feeders'
import type {
  ActiveFixture,
  CreateFixtureRequest,
  RetireFixtureRequest,
  UpdateFixtureRequest,
} from '../../types/assets/fixtures'
import type {
  IotNodeItem,
  CreateIotNodeRequest,
  UpdateIotNodeRequest,
  IotNodeCredential,
} from '../../types/assets/iot-nodes'

// ManagedFixture represents an active or historical fixture displayed in the fixtures table
export type ManagedFixture = ActiveFixture & {
  pole_id?: string | null
  pole_external_ref?: string | null
  removed_date?: string | null
}

export function useAssetData() {
  const dispatch = useDispatch()
  const currentUser = useSelector((state: RootState) => state.auth.user)
  const userCommuneId =
    currentUser?.communes?.[0]?.commune_id || currentUser?.commune_ids?.[0] || ''

  const {
    poles: backendPoles,
    cabinets: backendCabinets,
    segments: backendSegments,
    feeders: backendFeeders,
    iotNodes: backendIotNodes,
    isLoadingAssets,
    loadAssetsError,
    isMutating,
    mutationError,
  } = useSelector((state: RootState) => state.assets)

  const [poles, setPoles] = useState<PoleListItem[]>([])
  const [cabinets, setCabinets] = useState<CabinetListItem[]>([])
  const [segments, setSegments] = useState<SegmentListItem[]>([])
  const [feeders, setFeeders] = useState<FeederListItem[]>([])
  const [iotNodes, setIotNodes] = useState<IotNodeItem[]>([])

  // Fetch real assets from Backend API on mount
  useEffect(() => {
    dispatch(fetchAssetsRequest())
  }, [dispatch])

  // Synchronize local table state when Backend data arrives
  useEffect(() => {
    if (backendPoles) {
      setPoles(backendPoles)
    }
  }, [backendPoles])

  useEffect(() => {
    if (backendCabinets) {
      setCabinets(backendCabinets)
    }
  }, [backendCabinets])

  useEffect(() => {
    if (backendSegments) {
      setSegments(backendSegments)
    }
  }, [backendSegments])

  useEffect(() => {
    if (backendFeeders) {
      setFeeders(backendFeeders)
    }
  }, [backendFeeders])

  useEffect(() => {
    if (backendIotNodes) {
      setIotNodes(backendIotNodes)
    }
  }, [backendIotNodes])

  // Fixtures are derived dynamically from poles carrying an active lamp
  const fixtures: ManagedFixture[] = useMemo(() => {
    return poles
      .filter((p) => p.active_fixture)
      .map((p) => {
        return {
          ...(p.active_fixture as ActiveFixture),
          pole_id: p.pole_id,
          pole_external_ref: p.external_ref,
          removed_date: null,
        }
      })
  }, [poles])

  // --- Pole Handlers (Redux-Saga First) ---
  const handleAddPole = async (data: PoleListItem) => {
    await handleAddPoles([data])
  }

  // `routeLine`: hình tuyến đã uốn tay trên form thêm cột (cả loạt cột cùng một tuyến)
  const handleAddPoles = async (dataList: PoleListItem[], routeLine?: [number, number][]) => {
    if (!dataList || dataList.length === 0) return

    const bulkPayload = dataList.map((item) => {
      const createReq: CreatePoleRequest = {
        external_ref: item.external_ref || null,
        segment_id: item.segment_id || null,
        feeder_id: item.feeder_id || null,
        commune_id: item.commune_id || userCommuneId || null,
        geom_wkt: item.location ? `POINT(${item.location.lng} ${item.location.lat})` : null,
        near_sensitive_poi: !!item.near_sensitive_poi,
        data_source: item.data_source || 'field',
        note: item.note ?? null,
        install_date: item.install_date,
        managing_unit: item.managing_unit,
        is_owned: item.is_owned,
        material: item.material as CreatePoleRequest['material'],
        material_other: item.material_other,
        height_m: item.height_m,
        cross_section_size_mm: item.cross_section_size_mm,
        cross_section_shape: item.cross_section_shape as CreatePoleRequest['cross_section_shape'],
        cross_section_shape_other: item.cross_section_shape_other,
      }

      // Bộ đèn chỉ tạo khi có công suất thật; thiếu số bóng, ngày lắp thì để trống, không tự điền
      let fixtureReq: CreateFixtureRequest | undefined = undefined
      const lampWatt = Number(item.active_fixture?.lamp_watt)
      const lampCount = Number(item.active_fixture?.lamp_count)
      if (item.active_fixture && item.pole_id && lampWatt > 0) {
        fixtureReq = {
          pole_id: item.pole_id,
          fixture_type: item.active_fixture.fixture_type || 'led_road_lamp',
          power_source: item.active_fixture.power_source || 'grid',
          lamp_watt: lampWatt,
          ...(lampCount > 0 ? { lamp_count: lampCount } : {}),
          install_date: item.active_fixture.install_date || null,
          warranty_expiry: item.active_fixture.warranty_expiry || null,
          data_source: item.active_fixture.data_source || 'field',
        }
      }

      return { pole: createReq, fixture: fixtureReq, routeLine }
    })

    dispatch(createPolesBulkRequest(bulkPayload))
  }

  const handleUpdatePole = async (updated: PoleListItem, routeLine?: [number, number][]) => {
    if (!updated.pole_id) {
      toast.error('Thiếu mã định danh cột để cập nhật!')
      return
    }

    dispatch(updatePoleRequest({ poleId: updated.pole_id, data: poleUpdateRequest(updated), routeLine }))
  }

  const handleDeletePole = async (poleId: string) => {
    dispatch(deletePoleRequest(poleId))
  }

  // --- Fixture Handlers (Redux-Saga First) ---
  const handleAddFixture = async (data: CreateFixtureRequest) => {
    await handleAddFixtures([data])
  }

  const handleAddFixtures = async (dataList: CreateFixtureRequest[]) => {
    if (!dataList || dataList.length === 0) return
    dispatch(createFixturesBulkRequest(dataList))
  }

  const handleUpdateFixture = (fixtureId: string, data: UpdateFixtureRequest) => {
    dispatch(updateFixtureRequest({ fixtureId, data }))
  }

  const handleRetireFixture = async (fixtureId: string, req: RetireFixtureRequest) => {
    dispatch(retireFixtureRequest({ fixtureId, data: req }))
  }

  // --- Cabinet Handlers (Redux-Saga First) ---
  const handleAddCabinet = async (data: CabinetListItem) => {
    await handleAddCabinets([data])
  }

  const handleAddCabinets = async (newCabinetsList: CabinetListItem[]) => {
    if (!newCabinetsList || newCabinetsList.length === 0) return

    const bulkPayload: CreateCabinetRequest[] = newCabinetsList.map((item) => ({
      external_ref: item.external_ref || item.cabinet_id || null,
      cabinet_name: item.cabinet_name || item.cabinet_id || null,
      commune_id: item.commune_id || userCommuneId || null,
      geom_wkt: item.location ? `POINT(${item.location.lng} ${item.location.lat})` : null,
      data_source: item.data_source || 'field',
      install_date: item.install_date,
      managing_unit: item.managing_unit,
      rated_capacity_kva: item.rated_capacity_kva,
      maintenance_interval_months: item.maintenance_interval_months,
    }))

    dispatch(createCabinetsBulkRequest(bulkPayload))
  }

  const handleUpdateCabinet = async (updated: CabinetListItem) => {
    if (!updated.cabinet_id) {
      toast.error('Thiếu mã định danh tủ điện để cập nhật!')
      return
    }

    const updateReq: UpdateCabinetRequest = {
      external_ref: updated.external_ref || null,
      cabinet_name: updated.cabinet_name || null,
      geom_wkt: updated.location
        ? `POINT(${updated.location.lng} ${updated.location.lat})`
        : null,
      data_source: updated.data_source || 'field',
      // Sổ tài sản: undefined thì JSON bỏ khoá (BE giữ nguyên), null thì BE xoá giá trị
      install_date: updated.install_date,
      managing_unit: updated.managing_unit,
      rated_capacity_kva: updated.rated_capacity_kva,
      maintenance_interval_months: updated.maintenance_interval_months,
    }

    dispatch(updateCabinetRequest({ cabinetId: updated.cabinet_id, data: updateReq }))
  }

  const handleDeleteCabinet = async (cabinetId: string) => {
    dispatch(deleteCabinetRequest(cabinetId))
  }

  // --- Feeder Handlers (Redux-Saga First) ---
  const handleAddFeeder = async (data: CreateFeederRequest) => {
    dispatch(createFeederRequest(data))
  }

  const handleAddFeeders = async (list: CreateFeederRequest[]) => {
    dispatch(createFeedersBulkRequest(list))
  }

  const handleUpdateFeeder = async (feederId: string, updated: UpdateFeederRequest) => {
    dispatch(updateFeederRequest({ feederId, data: updated }))
  }

  const handleDeleteFeeder = async (feederId: string) => {
    dispatch(deleteFeederRequest(feederId))
  }

  // --- Segment Handlers (Redux-Saga First) ---
  const handleAddSegment = async (data: SegmentListItem, poleIds: string[]) => {
    const createReq: CreateSegmentRequest = {
      external_ref: data.external_ref || null,
      segment_name: data.segment_name || null,
      road_class: data.road_class || 'inter_commune',
      // Chỉ tuyến đã có hình mới có chiều dài
      ...(Number(data.length_m) > 0 ? { length_m: Number(data.length_m) } : {}),
      commune_id: data.commune_id || userCommuneId || null,
      // Chưa có hình thì bỏ hẳn geom_wkt để BE tạo tuyến chưa có hình
      ...('geom_wkt' in data && typeof data.geom_wkt === 'string' ? { geom_wkt: data.geom_wkt } : {}),
      data_source: data.data_source || 'field',
      pole_ids: poleIds,
    }

    dispatch(createSegmentRequest(createReq))
  }

  const handleUpdateSegment = async (updated: SegmentListItem, poleIds: string[]) => {
    if (!updated.segment_id) {
      toast.error('Thiếu mã định danh tuyến đường để cập nhật!')
      return
    }

    const updateReq: UpdateSegmentRequest = {
      external_ref: updated.external_ref || null,
      segment_name: updated.segment_name,
      road_class: updated.road_class || 'inter_commune',
      ...(Number(updated.length_m) > 0 ? { length_m: Number(updated.length_m) } : {}),
      ...('geom_wkt' in updated && typeof updated.geom_wkt === 'string' ? { geom_wkt: updated.geom_wkt } : {}),
      data_source: updated.data_source || 'field',
      pole_ids: poleIds,
    }

    dispatch(updateSegmentRequest({ segmentId: updated.segment_id, data: updateReq }))
  }

  const handleDeleteSegment = async (segmentId: string) => {
    dispatch(deleteSegmentRequest(segmentId))
  }

  const handleDrawSegment = (segmentId: string) => {
    dispatch(drawSegmentRequest(segmentId))
  }

  // --- IoT Node Handlers (Redux-Saga First) ---
  const handleAddIotNode = async (data: CreateIotNodeRequest) => {
    dispatch(createIotNodeRequest(data))
  }

  const handleUpdateIotNode = async (nodeId: string, data: UpdateIotNodeRequest) => {
    dispatch(updateIotNodeRequest({ nodeId, data }))
  }

  const handleDeleteIotNode = async (nodeId: string) => {
    dispatch(deleteIotNodeRequest(nodeId))
  }

  const handleSetRelay = async (nodeId: string, relayNo: number, feederId: string | null) => {
    dispatch(
      setIotNodeRelayRequest({
        nodeId,
        relayNo,
        data: { feeder_id: feederId },
      })
    )
  }

  const handleIssueCredential = (
    nodeId: string,
    onSuccess: (cred: IotNodeCredential) => void,
    onError?: () => void
  ) => {
    dispatch(issueIotNodeCredentialRequest({ nodeId, onSuccess, onError }))
  }

  // --- Import Handler ---
  const handleImportSuccess = useCallback(
    (count: number) => {
      toast.success(`Đã đồng bộ thành công ${count} tài sản vào Hệ thống! Dữ liệu mới đã sẵn sàng.`)
    },
    []
  )

  return {
    poles,
    fixtures,
    cabinets,
    segments,
    feeders,
    iotNodes,
    isLoadingAssets,
    loadAssetsError,
    isMutating,
    mutationError,
    handleAddPole,
    handleAddPoles,
    handleUpdatePole,
    handleAddFixture,
    handleAddFixtures,
    handleUpdateFixture,
    handleRetireFixture,
    handleAddCabinet,
    handleAddCabinets,
    handleUpdateCabinet,
    handleAddFeeder,
    handleAddFeeders,
    handleUpdateFeeder,
    handleDeleteFeeder,
    handleDeleteCabinet,
    handleDeletePole,
    handleDeleteSegment,
    handleDrawSegment,
    handleAddSegment,
    handleUpdateSegment,
    handleAddIotNode,
    handleUpdateIotNode,
    handleDeleteIotNode,
    handleSetRelay,
    handleIssueCredential,
    handleImportSuccess,
  }
}
