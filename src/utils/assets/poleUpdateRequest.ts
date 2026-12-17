import type { PoleListItem, UpdatePoleRequest } from '../../types/assets/poles'

/** Cột đã sửa trong form Sửa cột → body PUT /assets/poles/{id}. Dùng chung cho tab tài sản và Bản đồ GIS. */
export const poleUpdateRequest = (updated: PoleListItem): UpdatePoleRequest => ({
  external_ref: updated.external_ref || updated.pole_id,
  segment_id: updated.segment_id || null,
  feeder_id: updated.feeder_id || null,
  geom_wkt: updated.location ? `POINT(${updated.location.lng} ${updated.location.lat})` : null,
  near_sensitive_poi: !!updated.near_sensitive_poi,
  data_source: updated.data_source || 'field',
  note: updated.note ?? null,
  // Sổ tài sản: undefined thì JSON bỏ khoá (BE giữ nguyên), null thì BE xoá giá trị
  install_date: updated.install_date,
  managing_unit: updated.managing_unit,
  is_owned: updated.is_owned,
  material: updated.material as UpdatePoleRequest['material'],
  material_other: updated.material_other,
  height_m: updated.height_m,
  cross_section_size_mm: updated.cross_section_size_mm,
  cross_section_shape: updated.cross_section_shape as UpdatePoleRequest['cross_section_shape'],
  cross_section_shape_other: updated.cross_section_shape_other,
})
