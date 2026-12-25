import { confirmWeights, ratioWarning } from './weightSanity'
import { STONE_SET_SOURCE_LABEL, stone3dMismatch, stone3dShare, stoneReturnPreview, stoneSetWeight } from './stoneReturn'
import { Stone3dMismatchAlert } from './Stone3dMismatchAlert'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Box, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import type {
  CastingPayload,
  HandoverPayload,
  OrderImage,
  OrderWorkTicket,
  ProductionOrderDetail,
  ReturnPayload,
  StageCode,
  StageEntry,
} from '../api/productionOrders'
import { ctToGram, CT_PER_GRAM, formatCt, formatQty, gramToCt } from '../api/inventory'
import {
  CrudDialogShell,
  FormQtyField,
  FormRow,
  FormSelect,
  FormTextField,
  TextInput,
} from '../components/ui'
import { useOperatorName } from '../hooks/useOperatorName'
import { defectNoteText } from '../api/defectTypes'
import { isCopperMetal, metalOf, metalWord, recoveredMaterialName, singleRecoveryMetal, useMetalTypes } from '../api/metalTypes'
import {
  HandoverMaterialsField,
  handoverLinePayload,
  type HandoverMaterialLine,
} from './MaterialRequests'
import { FormDefectType } from './FormDefectType'
import { FormImageField } from './FormImageField'
import { type StageWorker, workersForStage } from './stageWorkers'
import { KcsImages } from './KcsImages'
import { StoneEstimateNote } from './StoneEstimateNote'
import {
  canReportStageDefect,
  formatDateShort,
  PHOTO_ONLY_STAGES,
  QC_STOCK_RECOVERY_STAGES,
  SILVER_LOSS_LIMITS,
  silverLossLevel,
  STAGE_LABEL,
} from './catalog'

const DATE_LABEL = { inputLabel: { shrink: true } }

/** Hao hụt bạc: đạt / cần xem lại / quá cao — cùng ngưỡng với màu trên phiếu thợ. */
const LOSS_SEVERITY = { ok: 'success', warn: 'warning', high: 'error' } as const

/**
 * Hao tổn một khâu: thiếu bao nhiêu so với số đã giao, kèm %. Mặc định % tính trên chính số
 * giao; khâu Vào đá truyền `base` là TL bạc giao để đá không làm loãng mẫu số.
 */
export function lossOf(handed: number, back: number, base = handed) {
  return { value: handed - back, percent: base > 0 ? ((handed - back) / base) * 100 : null }
}

/** Gram cân đo lấy 4 số lẻ như trên kho — tránh số lẻ nhị phân khi trừ. */
function round4(value: number) {
  return Math.round(value * 10000) / 10000
}

/**
 * Cắt giá trị vừa gõ về đúng mức trần — QC không nhập quá số đã giao được, nhờ vậy hao hụt
 * không bao giờ âm. `null` là không có trần (khâu cũ chưa ghi số giao).
 */
export const capAt = (max: number | null) => (value: string) =>
  max != null && value !== '' && Number(value) > max ? String(max) : value

// ---------------------------------------------------------------- Giao thợ

/**
 * Hàng của phiếu đã qua khâu Vào đá (QC đã nhận lại) trước mốc `before` chưa. Từ đó đá và
 * bạc đã gắn thành một BTP: các khâu sau giao, cân lại và tính hao tổn trên cả cụm BTP.
 */
export function carriesStone(
  stages: readonly StageEntry[],
  subTicketId: string | null,
  before?: string,
) {
  return stages.some(
    (item) =>
      item.stage === 'STONE_SETTING' &&
      item.subTicketId === subTicketId &&
      item.returnedAt != null &&
      (before == null || item.handedAt < before),
  )
}

/**
 * Chỉ định thợ và ghi sẵn nội dung giao trên phiếu mẹ; thợ xác nhận nhận hàng ở bước sau. Nguội tự
 * gắn phôi, thủ kho nhập TL phôi cân; Vào đá chọn đá; Khắc ("Giao Khắc") trở đi chỉ chọn thợ — hàng chuyển nguyên từ khâu trước.
 */
export function AssignReceiptDialog({
  open,
  order,
  ticket,
  stages,
  workers,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  order: ProductionOrderDetail
  ticket: OrderWorkTicket | null
  stages: StageCode[]
  workers: StageWorker[]
  saving: boolean
  onClose: () => void
  onSave: (payload: HandoverPayload & { stage: StageCode }) => void
}) {
  type Values = {
    stage: StageCode | ''
    craftsmanUserId: string
    handedQty: string
    handedSilverWeight: string
    note: string
    materials: HandoverMaterialLine[]
  }
  const form = useAppForm<Values>({
    defaultValues: {
      stage: '',
      craftsmanUserId: '',
      handedQty: '',
      handedSilverWeight: '',
      note: '',
      materials: [],
    },
  })
  const stage = useWatch({ control: form.control, name: 'stage' })
  const craftsmanUserId = useWatch({ control: form.control, name: 'craftsmanUserId' })
  const stageWorkers = useMemo(() => workersForStage(workers, stage), [workers, stage])
  // Đổi khâu thì thợ đã chọn không làm khâu mới phải chọn lại.
  useEffect(() => {
    if (craftsmanUserId && !stageWorkers.some((worker) => worker.id === craftsmanUserId)) {
      form.setValue('craftsmanUserId', '')
    }
  }, [craftsmanUserId, stageWorkers, form])
  const handedQty = useWatch({ control: form.control, name: 'handedQty' })
  const [uploading, setUploading] = useState(false)
  const availableQty = ticket?.availableQty ?? order.qty
  useEffect(() => {
    if (open) form.setValue('handedQty', String(availableQty))
  }, [open, availableQty, form])
  const cutBtp =
    order.cut?.btpMaterialId && order.cut.leftQty != null && order.cut.leftWeight != null
      ? {
          materialId: order.cut.btpMaterialId,
          leftQty: Number(order.cut.leftQty),
          leftWeight: Number(order.cut.leftWeight),
        }
      : null
  const firstStage = order.stages.length === 0
  /** Đã "Chuyển khâu" bỏ Nguội: khâu đầu tiên của phiếu mẹ nhận thẳng phôi sau đúc như Nguội (khớp BE). */
  const blankFirst = stage !== '' && stage !== 'FILING' && firstStage && (order.skippedStages ?? []).includes('FILING')
  const autoCutBtp = (stage === 'FILING' || blankFirst) && cutBtp != null
  const missingCutBtpLink = stage === 'FILING' && Boolean(order.cutAt) && cutBtp == null
  const autoCutQty = Number(handedQty)
  const autoCutWeight =
    cutBtp && Number.isInteger(autoCutQty) && autoCutQty > 0 && autoCutQty <= cutBtp.leftQty
      ? autoCutQty === cutBtp.leftQty
        ? cutBtp.leftWeight
        : Math.round((cutBtp.leftWeight * autoCutQty / cutBtp.leftQty) * 10_000) / 10_000
      : null
  /** Giao nốt phôi cuối thì nhận hết TL còn lại — không sửa TL (khớp BE). */
  const lastBlanks = autoCutBtp && cutBtp != null && autoCutQty === cutBtp.leftQty
  const cutBtpLabel = cutBtp
    ? order.btp?.id === cutBtp.materialId
      ? [order.btp.sku, order.btp.name].filter(Boolean).join(' — ')
      : 'phôi của đơn (BTP S925)'
    : ''
  /**
   * Vào đá: hàng đạt khâu trước đã nhập kho BTP (BTP đã nguội của đơn) thì hệ thống tự xuất khi
   * thợ nhận hàng — thủ kho chỉ chọn đá, không nhập TL bạc hay chọn lại BTP (khớp BE).
   */
  const previousEntry = order.stages.filter((item) => item.subTicketId == null).at(-1) ?? null
  /** Khắc / Đánh bóng / Xi: hàng chuyển nguyên từ khâu trước — thủ kho chỉ chọn thợ (khớp BE). */
  const carryOver = stage !== '' && stage !== 'FILING' && stage !== 'STONE_SETTING' && previousEntry != null
  const autoFiledBtp =
    (stage === 'STONE_SETTING' || carryOver) && previousEntry?.outputMaterialId != null ? previousEntry : null
  const resetForOpen = useRef(false)
  useEffect(() => {
    if (!open) {
      resetForOpen.current = false
      return
    }
    // Props cập nhật khi trang làm mới dữ liệu nền; không được reset lựa chọn người dùng đang nhập.
    if (resetForOpen.current) return
    resetForOpen.current = true
    form.reset({
      stage: stages[0] ?? '',
      craftsmanUserId: '',
      handedQty: String(ticket?.availableQty ?? order.qty),
      handedSilverWeight: ticket?.availableSilver ?? '',
      note: '',
      materials: [],
    })
  }, [open, stages, ticket, order.qty, order.stages.length, form])
  // Đặt sau lần reset lúc mở: Nguội điền sẵn TL phôi chia đều, thủ kho cân lại rồi sửa.
  useEffect(() => {
    if (open && autoCutWeight != null) form.setValue('handedSilverWeight', String(autoCutWeight))
  }, [open, autoCutWeight, form])

  return (
    <CrudDialogShell<Values>
      open={open}
      kind="create"
      titles={{
        create: stage === 'ENGRAVING' ? 'Giao Khắc' : 'Giao khâu cho thợ',
        edit: 'Giao khâu cho thợ',
        view: 'Giao khâu cho thợ',
      }}
      form={form}
      onSubmit={(values) => {
        if (!values.stage) return
        // Bỏ Nguội rồi giao Vào đá: phôi tự gắn, thủ kho vẫn chọn đá cấp cho thợ.
        const materialLines =
          (autoCutBtp && values.stage !== 'STONE_SETTING') || carryOver ? [] : values.materials
        onSave({
          stage: values.stage,
          craftsmanUserId: values.craftsmanUserId,
          handedQty: availableQty,
          // Bạc vào khâu lấy từ dòng BTP xuất kho; đá giao máy chủ tính từ các dòng đá — không gửi
          // kèm tổng, gửi cả hai là cộng đôi.
          // Nguội: TL phôi thủ kho cân — BE ghi vào dòng xuất BTP, không thành TL chuyển tay.
          handedSilverWeight: autoCutBtp
            ? lastBlanks
              ? null
              : values.handedSilverWeight || null
            : firstStage || autoFiledBtp || carryOver
              ? null
              : values.handedSilverWeight || null,
          note: values.note.trim(),
          materials: materialLines.map(handoverLinePayload),
        })
      }}
      saving={saving}
      submitDisabled={!stage || !craftsmanUserId || uploading}
      submitLabel="Giao cho thợ"
      pendingLabel="Đang giao…"
      maxWidth="sm"
      onClose={onClose}
      onExited={() => undefined}
    >
      <Alert severity="info" sx={{ mt: 1 }}>
        Lưu thông tin giao trước. Kho chỉ xuất hàng khi thợ bấm “Xác nhận”.
      </Alert>
      <Typography variant="body2" sx={{ mt: 1 }}>Khâu: <b>{stage ? STAGE_LABEL[stage] : '—'}</b></Typography>
      <FormRow columns={1}>
        <FormSelect<Values>
          name="craftsmanUserId"
          label="Thợ"
          required
          options={stageWorkers.map((worker) => ({ value: worker.id, label: worker.fullName || worker.username }))}
        />
      </FormRow>
      <FormRow columns={2}>
        <FormTextField<Values>
          name="handedQty"
          label="Số lượng giao"
          type="number"
          readOnly
          required
          rules={{
            validate: (value) => {
              const qty = Number(value)
              if (!Number.isInteger(qty) || qty < 1) return 'Số lượng giao phải từ 1'
              if (ticket && qty > ticket.availableQty) return `Không quá số phiếu đang có (${ticket.availableQty})`
              if (autoCutBtp && cutBtp && qty > cutBtp.leftQty) {
                return `Phôi BTP đã cắt chỉ còn ${formatQty(String(cutBtp.leftQty))} chiếc`
              }
              return true
            },
          }}
        />
        {autoCutBtp && cutBtp ? (
          <FormQtyField<Values>
            name="handedSilverWeight"
            label="TL phôi giao (g)"
            required
            readOnly={lastBlanks}
            rules={{
              validate: (value) => {
                if (lastBlanks) return true
                const weight = Number(value)
                if (!(weight > 0)) return 'Nhập TL phôi giao'
                if (weight >= cutBtp.leftWeight) return `Phải nhỏ hơn ${formatQty(String(cutBtp.leftWeight))} g`
                return true
              },
            }}
          />
        ) : !firstStage && !autoFiledBtp && !carryOver ? (
          <FormQtyField<Values>
            name="handedSilverWeight"
            label="TL bạc giao (g)"
            required
            rules={{ validate: (value) => Number(value) > 0 || 'Nhập trọng lượng bạc giao' }}
          />
        ) : null}
      </FormRow>
      {autoCutBtp && cutBtp ? (
        <Alert severity="info" sx={{ mt: 1 }}>
          Tự gắn {cutBtpLabel}. Còn {formatQty(String(cutBtp.leftQty))} chiếc ·{' '}
          {formatQty(String(cutBtp.leftWeight))} g.{' '}
          {lastBlanks
            ? `Giao nốt ${autoCutQty} phôi cuối — nhận hết TL còn lại.`
            : 'Đã điền TL chia đều — cân lại rồi sửa nếu khác.'}{' '}
          Kho xuất khi thợ bấm “Xác nhận”.
        </Alert>
      ) : null}
      {autoCutBtp && cutBtp && stage === 'STONE_SETTING' ? (
        <>
          <StoneEstimateNote order={order} qty={availableQty} />
          <HandoverMaterialsField
            form={form}
            stage={stage}
            blank={cutBtp}
            stoneOnly
            readOnly={saving}
            onUploadingChange={setUploading}
          />
        </>
      ) : null}
      {autoCutBtp && cutBtp ? null : (
        <>
          {missingCutBtpLink ? (
            <Alert severity="warning" sx={{ mt: 1 }}>
              Đơn đã có thời điểm cắt cây nhưng chưa lưu mã phôi BTP và số lượng cân trên phiếu mẹ,
              nên chưa thể tự gắn phôi. Hãy kiểm tra dữ liệu cắt cây; nếu cần giao ngay, chọn BTP thủ công.
            </Alert>
          ) : null}
          {autoFiledBtp ? (
            <Alert severity="info" sx={{ mt: 1 }}>
              Tự xuất BTP đã {STAGE_LABEL[autoFiledBtp.stage].toLowerCase()} của đơn:{' '}
              {autoFiledBtp.returnedQty ?? availableQty} chiếc · {formatQty(autoFiledBtp.returnedSilverWeight ?? '0')} g.
              Kho xuất khi thợ bấm “Xác nhận”.
            </Alert>
          ) : carryOver && previousEntry ? (
            <Alert severity="info" sx={{ mt: 1 }}>
              Hàng chuyển từ khâu {STAGE_LABEL[previousEntry.stage]}: {previousEntry.returnedQty ?? availableQty} chiếc ·{' '}
              {formatQty(previousEntry.returnedSilverWeight ?? '0')} g. Không xuất kho.
            </Alert>
          ) : null}
          {stage === 'STONE_SETTING' ? <StoneEstimateNote order={order} qty={availableQty} /> : null}
          {carryOver ? null : (
            <HandoverMaterialsField
              form={form}
              stage={stage || null}
              blank={cutBtp}
              stoneOnly={autoFiledBtp != null}
              readOnly={saving}
              onUploadingChange={setUploading}
            />
          )}
        </>
      )}
      <FormTextField<Values> name="note" label="Ghi chú" multiline minRows={2} maxRows={5} />
    </CrudDialogShell>
  )
}

// ---------------------------------------------------------------- QC nhận lại

/** Các ô cân QC ghi — cộng lại không vượt bạc vào khâu (+ đá ở Vào đá). */
const SILVER_FIELDS = [
  'returnedSilverWeight',
  'btpRecoveredWeight',
  'silverRecoveredWeight',
  'scrapS999Weight',
  'scrapRecoveredWeight',
  'copperRecoveredWeight',
] as const
type SilverField = (typeof SILVER_FIELDS)[number]

/** Kết quả QC ở Nguội / Vào đá: không lỗi, lỗi một phần, lỗi toàn bộ (phiếu dừng ở khâu này). */
type QcOutcome = 'ok' | 'partial' | 'all'
const QC_OUTCOMES: { value: QcOutcome; label: string; color: 'success' | 'warning' | 'error' }[] = [
  { value: 'ok', label: 'Không lỗi', color: 'success' },
  { value: 'partial', label: 'Lỗi một phần', color: 'warning' },
  { value: 'all', label: 'Lỗi toàn bộ', color: 'error' },
]

type ReturnValues = {
  returnedQty: string
  returnedSilverWeight: string
  /** Nguội / Vào đá / Đánh bóng / Xi: SL hàng lỗi QC tách ra. */
  defectQty: string
  /** Loại lỗi trong Danh mục. */
  defectTypeId: string
  /** Ghi chú lỗi — hiện sau tên loại ở cột Lỗi của phiếu. */
  defectReason: string
  btpRecoveredWeight: string
  silverRecoveredWeight: string
  /** Nguội / Vào đá: S999 thừa (g). */
  scrapS999Weight: string
  /** Nguội → Xi: bạc thu hồi thừa (g) — hàng vào đá trên sáp, nhập mã Bạc thu hồi A00189 thay vì S925. */
  scrapRecoveredWeight: string
  /** Nguội → Xi, đơn bạc / vàng: đồng thu hồi (g) — nhập mã Đồng vàng A00210. */
  copperRecoveredWeight: string
  /** Vào đá của phiếu con: TL gói đá thừa theo từng mã đã cấp (ct — gửi API đổi ra g). */
  /** `count`: số viên thừa QC đếm — chỉ mã cấp kèm số viên; mã chỉ cấp theo ct để trống. */
  returnedStones: Array<{ materialId: string; weight: string; count: string; brokenWeight: string; brokenCount: string }>
  /** Vào đá: số viên trả lại của dòng cấp cũ không cân gói. */
  legacyReturnedCount: string
  note: string
  /** Ảnh làm chứng QC — bắt buộc ở mọi khâu Nguội → Xi. */
  images: OrderImage[]
}

/** Gói đá thừa trống theo từng mã có cân gói lúc cấp — sửa lại thì điền số QC cân lần trước. */
/** Mã đá còn túi đang giữ (có cân gói) — QC cân gói thừa từng mã; túi đã trả hết giữa khâu thì bỏ. */
function weighedLinesOf(entry: StageEntry) {
  return entry.stoneLines.filter((line) => line.weight != null && Number(line.weight) > 0)
}

function returnedStonesOf(entry: StageEntry) {
  return weighedLinesOf(entry).map((line) => ({
    materialId: line.materialId,
    weight: entry.returnedAt ? gramToCt(line.returnedWeight) : '',
    count: entry.returnedAt && line.stoneCount != null && line.returnedCount != null ? String(line.returnedCount) : '',
    brokenWeight: entry.returnedAt && line.brokenWeight ? gramToCt(line.brokenWeight) : '',
    brokenCount: entry.returnedAt && line.brokenCount != null ? String(line.brokenCount) : '',
  }))
}

/** QC nhận lại hàng từ thợ và cân lại bạc. Người QC là tài khoản đang đăng nhập. */
export function KcsReturnDialog({
  order,
  entry,
  saving,
  onClose,
  onSave,
}: {
  /** Đơn đang mở — xem phiếu đã qua khâu Vào đá chưa để cân theo BTP. */
  order: ProductionOrderDetail
  entry: StageEntry | null
  saving: boolean
  onClose: () => void
  onSave: (payload: ReturnPayload) => void
}) {
  const operatorName = useOperatorName()
  const [uploading, setUploading] = useState(false)
  // Đơn vàng: nguyên liệu thừa nhập mã vàng thu hồi đúng tuổi, không có S999.
  const metalTypes = useMetalTypes()
  const metal = metalOf(metalTypes.data, order.metalType)
  // Vàng / đồng: thu hồi vào một mã theo kim loại của đơn, không có ô S999.
  const gold = singleRecoveryMetal(metal)
  const word = metalWord(metal)
  /** Đơn đồng: ô nguyên liệu thừa đã là đồng, không cần ô đồng thu hồi riêng. */
  const copperOrder = isCopperMetal(metal)
  const recoveredName = recoveredMaterialName(metal)
  const spareLabel = gold ? `Nguyên liệu ${word} thừa (g)` : 'Nguyên liệu thừa S925 (g)'
  /** Đơn bạc vào đá trên sáp: không có ô S925 thừa — hàng lỗi + bạc thừa vào Bạc thu hồi A00189. */
  const onWax = !gold && order.stoneOnWax === true
  /** Nguội / Vào đá / Đánh bóng / Xi: QC chọn kết quả trước — form chỉ hiện ô của kết quả đó. */
  const [outcome, setOutcome] = useState<QcOutcome>('ok')
  const form = useAppForm<ReturnValues>({
    defaultValues: {
      images: [],
      returnedQty: '',
      returnedSilverWeight: '',
      defectQty: '',
      defectTypeId: '',
      defectReason: '',
      btpRecoveredWeight: '',
      silverRecoveredWeight: '',
      scrapS999Weight: '',
      scrapRecoveredWeight: '',
      copperRecoveredWeight: '',
      returnedStones: [],
      legacyReturnedCount: '',
      note: '',
    },
  })

  useEffect(() => {
    if (!entry) return
    const legacyCount =
      entry.returnedAt && entry.stoneLines.some((line) => line.weight == null)
        ? String(
            entry.stoneLines
              .filter((line) => line.weight == null)
              .reduce((sum, line) => sum + (line.returnedCount ?? 0), 0),
          )
        : ''
    // Đã báo lỗi ở khâu tách hàng lỗi: điền sẵn cả lô là hàng lỗi, QC sửa lại theo hàng thật.
    const flagged = entry.defectReportedAt != null && canReportStageDefect(entry.stage)
    // Sửa lại kết quả đã nhận: điền sẵn số liệu QC đã nhập lần trước.
    if (entry.returnedAt) {
      setOutcome((entry.defectQty ?? 0) > 0 ? (entry.returnedQty === 0 ? 'all' : 'partial') : 'ok')
      form.reset({
        returnedQty: entry.returnedQty != null ? String(entry.returnedQty) : '',
        returnedSilverWeight: entry.returnedSilverWeight ?? '',
        defectQty: entry.defectQty != null ? String(entry.defectQty) : '',
        defectTypeId: entry.defectTypeId ?? '',
        defectReason: defectNoteText(entry),
        btpRecoveredWeight: entry.btpRecoveredWeight ?? '',
        // Đánh dấu vào đá trên sáp sau lần QC trước: số S925 cũ dồn sang ô bạc thu hồi thừa.
        silverRecoveredWeight: onWax ? '' : (entry.silverRecoveredWeight ?? ''),
        scrapS999Weight: entry.scrapS999Weight ?? '',
        scrapRecoveredWeight:
          onWax && Number(entry.silverRecoveredWeight ?? 0) > 0
            ? String(round4(Number(entry.silverRecoveredWeight) + Number(entry.scrapRecoveredWeight ?? 0)))
            : (entry.scrapRecoveredWeight ?? ''),
        copperRecoveredWeight: entry.copperRecoveredWeight ?? '',
        returnedStones: returnedStonesOf(entry),
        legacyReturnedCount: legacyCount,
        note: '',
        images: (entry.images ?? []).map((image) => ({ ...image, kind: 'PRODUCT' as const })),
      })
      return
    }
    // Đã báo lỗi giữa khâu: mở sẵn "Lỗi toàn bộ", QC đổi sang "Lỗi một phần" nếu còn hàng đạt.
    setOutcome(flagged ? 'all' : 'ok')
    form.reset({
      returnedQty: flagged ? '0' : entry.handedQty != null ? String(entry.handedQty) : '',
      returnedSilverWeight: flagged ? '0' : '',
      defectQty: flagged && entry.handedQty != null ? String(entry.handedQty) : '',
      defectTypeId: '',
      // Khâu đã bị báo lỗi: lấy lý do lúc báo làm ghi chú lỗi, QC sửa nếu cần.
      defectReason: flagged ? (entry.defectNote ?? '') : '',
      btpRecoveredWeight: '',
      silverRecoveredWeight: '',
      scrapS999Weight: '',
      scrapRecoveredWeight: '',
      copperRecoveredWeight: '',
      returnedStones: returnedStonesOf(entry),
      legacyReturnedCount: '',
      note: '',
      images: [],
    })
  }, [entry, form, onWax])
  const returnedStones = useWatch({ control: form.control, name: 'returnedStones' }) ?? []

  const [returnedQty, returnedSilver, btp, silverRecovered, scrapS999, scrapRecovered, copperRecovered] = useWatch({
    control: form.control,
    name: [
      'returnedQty',
      'returnedSilverWeight',
      'btpRecoveredWeight',
      'silverRecoveredWeight',
      'scrapS999Weight',
      'scrapRecoveredWeight',
      'copperRecoveredWeight',
    ],
  })
  /** Nguội / Vào đá: kết quả QC chờ thủ kho xác nhận rồi mới nhập kho, chuyển khâu. */
  const keeperStage =
    entry != null && (entry.stage === 'FILING' || entry.stage === 'STONE_SETTING')
  /**
   * Nguội / Vào đá / Đánh bóng / Xi: QC tách hàng đạt / hàng lỗi / nguyên liệu thừa trên cả phiếu mẹ
   * và phiếu con — hàng lỗi để thủ kho "Tạo phiếu bù".
   */
  const defectSplit = entry != null && canReportStageDefect(entry.stage)
  /** QC nhận lại 0 sp: phiếu đóng ở nhánh Lỗi (khâu qua thủ kho thì sau khi thủ kho xác nhận). */
  const allDefect = defectSplit ? outcome === 'all' : returnedQty === '0' && entry?.returnedAt == null
  /** Lỗi toàn bộ ở khâu không tách hàng lỗi thì bắt buộc lý do (phiếu chốt Lỗi ngay). */
  const reasonRequired = allDefect && !defectSplit
  /** Khâu tách hàng lỗi ghi lý do trong phần "Hàng lỗi"; khâu khác chỉ hỏi khi lỗi toàn bộ. */
  const showDefectReason = reasonRequired
  const defectSection = defectSplit && outcome !== 'ok'
  const handedQty = entry?.handedQty ?? null
  /** Khắc: QC chỉ chụp ảnh xác nhận, không cân — hao hụt Khắc tính gộp ở Đánh bóng. */
  const photoOnly = entry != null && PHOTO_ONLY_STAGES.includes(entry.stage)
  /** Đánh bóng / Xi: tách thu hồi như Nguội / Vào đá, nhập kho NVL ngay lúc QC lưu. */
  const stockAtQc = entry != null && QC_STOCK_RECOVERY_STAGES.includes(entry.stage)

  /** Đổi kết quả QC: điền sẵn số theo kết quả mới, xoá số của phần không còn dùng. */
  function chooseOutcome(next: QcOutcome) {
    if (next === outcome) return
    setOutcome(next)
    const handed = handedQty != null ? String(handedQty) : ''
    if (next === 'all') {
      form.setValue('returnedQty', '0')
      form.setValue('returnedSilverWeight', '0')
      form.setValue('defectQty', handed)
    } else {
      // Từ "Lỗi toàn bộ" quay lại: số đạt / TL đạt 0 là số tự điền, trả về trống cho QC nhập.
      if (outcome === 'all') {
        form.setValue('returnedQty', next === 'ok' ? handed : '')
        form.setValue('returnedSilverWeight', '')
      } else if (next === 'ok') {
        form.setValue('returnedQty', handed)
      }
      form.setValue('defectQty', '')
    }
    if (next === 'ok') {
      form.setValue('btpRecoveredWeight', '')
      form.setValue('defectTypeId', '')
      form.setValue('defectReason', '')
    }
    form.clearErrors()
  }
  const defectQtyValue = useWatch({ control: form.control, name: 'defectQty' })
  useEffect(() => {
    // Báo ngay khi đạt + lỗi vượt số đã giao, không đợi bấm lưu.
    if (defectSplit && form.getValues('defectQty')) void form.trigger('defectQty')
  }, [returnedQty, defectQtyValue, defectSplit, form])
  /** Giao = đạt + lỗi + thiếu — phần thiếu tính hao hụt số lượng. */
  const shortQty =
    defectSplit && handedQty != null
      ? handedQty - Number(returnedQty || 0) - (defectSection ? Number(defectQtyValue || 0) : 0)
      : null
  /**
   * Khâu Vào đá: đá và bạc đã gắn thành một BTP nên QC chỉ đếm và cân lại cả cụm, không tách
   * đá riêng. Mốc so là bạc giao + đá giao (BE coi như gắn hết số đá đã giao).
   */
  const stoneStage = entry?.stage === 'STONE_SETTING'
  /** Đá giữ chỗ của khâu: mã có cân gói thì QC cân gói thừa, dòng cấp cũ không cân thì đếm viên. */
  const weighedStones = stoneStage && entry ? weighedLinesOf(entry) : []
  const legacyStones = stoneStage ? (entry?.stoneLines ?? []).filter((line) => line.weight == null) : []
  // Túi thợ trả giữa khâu (đổi size) không còn là đá đã phát.
  const stoneHandedWeight = stoneStage
    ? Number(entry?.handedStoneWeight ?? 0) +
      Number(entry?.issuedStoneWeight ?? 0) -
      Number(entry?.stoneReturnedEarlyWeight ?? 0)
    : 0
  const legacyReturnedCount = useWatch({ control: form.control, name: 'legacyReturnedCount' })
  /** Tổng TL gói đá thừa QC đang nhập (g) — ô nhập theo ct. */
  const returnedPackGram = returnedStones.reduce((sum, line) => sum + Number(line.weight || 0), 0) / CT_PER_GRAM
  /** Tổng TL đá vỡ QC nhập (g) — không gắn lên hàng, nên trừ khỏi đá gắn như gói thừa (khớp BE). */
  const brokenGram = returnedStones.reduce((sum, line) => sum + Number(line.brokenWeight || 0), 0) / CT_PER_GRAM
  /**
   * TL đá gắn lên BTP = đá thực tế giao (TL đá cấp − gói thừa) — cùng cách BE tính lúc QC lưu.
   * QC cân cả cụm bạc + đá nên mốc so là bạc vào khâu + TL đá gắn.
   */
  const stoneSet =
    stoneStage && entry
      ? stoneSetWeight({
          handedGram:
            entry.handedStoneWeight != null || entry.issuedStoneWeight != null ? stoneHandedWeight : null,
          allWeighed: entry.stoneLines.length > 0 && legacyStones.length === 0,
          returnedPackGram: returnedPackGram + brokenGram,
          stonesHanded:
            entry.handedStoneCount != null || entry.issuedStoneCount > 0
              ? Math.max(
                  0,
                  (entry.handedStoneCount ?? 0) + entry.issuedStoneCount - (entry.stoneReturnedEarlyCount ?? 0),
                )
              : null,
          returnedCount: Number(legacyReturnedCount || 0) + returnedStones.reduce((sum, line) => sum + Number(line.brokenCount || 0), 0),
          earlyReturnedGram: Number(entry.stoneReturnedEarlyWeight ?? 0),
        })
      : null
  const stone = stoneSet?.gram ?? 0
  /** Đá thực tế gắn lên (g) = TL gói đang giữ − gói thừa QC nhập; có dòng cấp cũ không cân gói thì bỏ. */
  const stoneActualGram =
    weighedStones.length > 0 && legacyStones.length === 0
      ? Math.max(0, weighedStones.reduce((sum, line) => sum + Number(line.weight), 0) - returnedPackGram - brokenGram)
      : null
  /** TL đá 3D (chia theo SL giao) lệch xa đá thực tế → nhắc rà lại file 3D hoặc gói đá thừa. */
  const stone3dWarning =
    stoneStage && entry
      ? stone3dMismatch(
          stone3dShare(
            order.stoneWeight != null ? Number(order.stoneWeight) : null,
            order.qty,
            entry.handedQty ?? order.qty,
          ),
          stoneActualGram,
        )
      : null
  /** Bạc vào khâu = TL giao + bạc thợ xin xuất thêm — mốc tính hao hụt, khớp BE. */
  const silverInText = entry?.silverIn ?? entry?.handedSilverWeight ?? null
  const issuedMetal = Number(entry?.issuedMetalWeight ?? 0)
  /** Khâu Vào đá hoặc các khâu sau nó: hàng là BTP bạc + đá, QC cân và tính hao tổn cả cụm. */
  const btpWeight =
    stoneStage ||
    (entry != null && carriesStone(order.stages, entry.subTicketId, entry.handedAt))
  /** Hao tổn của khâu: thiếu bao nhiêu sản phẩm và hụt bao nhiêu bạc, mỗi thứ kèm %. */
  const loss = useMemo(() => {
    if (!entry) return null
    const handedQty = entry.handedQty
    const qty =
      handedQty != null && returnedQty !== '' && Number.isFinite(Number(returnedQty))
        ? lossOf(handedQty, Number(returnedQty))
        : null
    const handedSilver = silverInText != null ? Number(silverInText) : null
    // Đá giao cộng vào vế giao vì QC cân cả cụm; % vẫn tính trên bạc vào khâu (đá không hao).
    const back =
      Number(returnedSilver) +
      (Number(btp) || 0) +
      (Number(silverRecovered) || 0) +
      (Number(scrapS999) || 0) +
      (Number(scrapRecovered) || 0) +
      (Number(copperRecovered) || 0)
    const silver =
      handedSilver != null && returnedSilver
        ? lossOf(handedSilver + stone, back, handedSilver)
        : null
    // Chưa cân bạc mà hàng về đủ thì chưa có gì để cảnh báo — đừng hiện ô xanh trống rỗng.
    return silver || (qty && qty.value !== 0) ? { qty, silver } : null
  }, [entry, returnedQty, returnedSilver, stone, btp, silverRecovered, scrapS999, scrapRecovered, copperRecovered, silverInText])
  // Bạc quyết định màu cảnh báo; thiếu sản phẩm thì ít nhất cũng phải vàng để QC soi lại.
  const silverLevel = silverLossLevel(loss?.silver?.percent?.toFixed(2) ?? null) ?? 'ok'
  const lossLevel = silverLevel === 'ok' && (loss?.qty?.value ?? 0) > 0 ? 'warn' : silverLevel

  /**
   * Mốc chặn số cân lại: TL bạc đã giao, cộng TL đá đã giao ở khâu Vào đá vì QC cân cả cụm.
   * Khâu cũ chưa ghi TL giao thì không chặn.
   */
  const handedSilver = silverInText != null ? Number(silverInText) : null
  const silverLimit = handedSilver != null ? round4(handedSilver + stone) : null

  /**
   * Bạc còn được ghi vào một ô: bạc vào khâu trừ các ô cân còn lại (đạt, lỗi, thừa). Gõ quá thì
   * báo lỗi ngay tại ô và chặn lưu — không tự sửa số người dùng gõ, nhờ vậy hao hụt không âm.
   */
  function silverRoomFor(field: SilverField) {
    if (handedSilver == null) return null
    const values = form.getValues()
    const limit = handedSilver + stone
    const others = SILVER_FIELDS
      .filter((name) => name !== field)
      .reduce((sum, name) => sum + (Number(values[name]) || 0), 0)
    return Math.max(0, limit - others)
  }

  function silverRules(field: SilverField) {
    return {
      validate: (value: unknown) => {
        if (
          field === 'returnedSilverWeight' &&
          Number(form.getValues('returnedQty')) > 0 &&
          value !== '' && value != null && Number(value) <= 0
        ) {
          return 'Có sản phẩm đạt — trọng lượng sản phẩm đạt phải lớn hơn 0'
        }
        // Vào đá ghi đúng số cân thực tế — vượt mức dự kiến chỉ hỏi lại lúc lưu, không chặn.
        if (stoneStage) return true
        const room = silverRoomFor(field)
        if (room == null || value === '' || value == null) return true
        return Number(value) <= room + 1e-9
          ? true
          : `Vượt mức còn lại ${formatQty(String(round4(room)))} g — đạt + lỗi + thừa không quá ${formatQty(String(silverLimit))} g`
      },
    }
  }

  // Một ô đổi thì mức còn lại của các ô kia đổi theo — kiểm lại các ô đã có số.
  useEffect(() => {
    const filled = SILVER_FIELDS.filter((name) => form.getValues(name) !== '')
    if (filled.length) void form.trigger(filled)
  }, [returnedSilver, btp, silverRecovered, scrapS999, scrapRecovered, copperRecovered, form])

  const revising = entry?.returnedAt != null
  const title = revising
    ? `QC sửa lại — ${entry ? STAGE_LABEL[entry.stage] : ''} (lần ${(entry?.kcsRevisionCount ?? 0) + 1}/3)`
    : `${photoOnly ? 'QC xác nhận' : 'QC cân lại'} — ${entry ? STAGE_LABEL[entry.stage] : ''}`

  async function submit(values: ReturnValues) {
    const back =
      Number(values.returnedSilverWeight || 0) +
      Number(values.btpRecoveredWeight || 0) +
      Number(values.silverRecoveredWeight || 0) +
      Number(values.scrapS999Weight || 0) +
      Number(values.scrapRecoveredWeight || 0) +
      Number(values.copperRecoveredWeight || 0)
    if (
      !photoOnly &&
      silverLimit != null &&
      !(await confirmWeights([
        ratioWarning(
          back,
          'Nhận lại + thu hồi',
          silverLimit,
          stoneStage ? 'BTP dự kiến (bạc vào khâu + đá gắn)' : 'bạc vào khâu',
          stoneStage && back > silverLimit
            ? { min: 0.5, max: 1, note: 'nặng hơn dự kiến — kiểm tra lại TL đá đã cấp; vẫn lưu đúng số cân thực tế' }
            : { min: 0.5, max: 1, note: 'hao hụt khâu trên 50%' },
        ),
      ]))
    ) {
      return
    }
    onSave({
      returnedQty: values.returnedQty !== '' ? Number(values.returnedQty) : null,
      returnedSilverWeight: photoOnly ? null : values.returnedSilverWeight,
      defectQty: defectSplit ? (defectSection ? Number(values.defectQty || 0) : 0) : null,
      // Lỗi toàn bộ: không có hàng đạt — bỏ qua số đạt còn sót trong form.
      ...(defectSplit && outcome === 'all' ? { returnedQty: 0, returnedSilverWeight: '0' } : {}),
      defectReason: defectSplit && !defectSection ? null : values.defectReason.trim() || null,
      defectTypeId: defectSection ? values.defectTypeId || null : null,
      scrapS999Weight: keeperStage || stockAtQc ? values.scrapS999Weight || null : null,
      // Đơn vàng / đồng không có ô này (thu hồi một mã theo kim loại của đơn).
      scrapRecoveredWeight: (keeperStage || stockAtQc) && !gold ? values.scrapRecoveredWeight || null : null,
      // Đơn đồng: đồng thừa ghi ở ô nguyên liệu thừa của đơn. Có số mới gửi — BE bản cũ chưa nhận trường này.
      ...((keeperStage || stockAtQc) && !copperOrder && values.copperRecoveredWeight
        ? { copperRecoveredWeight: values.copperRecoveredWeight }
        : {}),
      btpRecoveredWeight: photoOnly ? null : values.btpRecoveredWeight || null,
      silverRecoveredWeight: photoOnly || onWax ? null : values.silverRecoveredWeight || null,
      ...(stoneStage && entry?.stoneLines.length
        ? {
            returnedStones: values.returnedStones
              .filter((line) => Number(line.weight) > 0 || Number(line.brokenWeight) > 0)
              .map((line) => ({
                materialId: line.materialId,
                weight: Number(line.weight) > 0 ? ctToGram(line.weight) : '0',
                ...(line.count !== '' ? { count: Number(line.count) } : {}),
                ...(Number(line.brokenWeight) > 0
                  ? {
                      brokenWeight: ctToGram(line.brokenWeight),
                      ...(line.brokenCount !== '' ? { brokenCount: Number(line.brokenCount) } : {}),
                    }
                  : {}),
              })),
            returnedStoneCount: legacyStones.length ? Number(values.legacyReturnedCount || 0) : null,
          }
        : {}),
      note: values.note.trim(),
      images: values.images.map(({ url, publicId, width, height }) => ({ url, publicId, width, height })),
    })
  }

  return (
    <CrudDialogShell<ReturnValues>
      open={entry != null}
      kind="create"
      titles={{ create: title, edit: title, view: title }}
      form={form}
      onSubmit={submit}
      saving={saving}
      submitDisabled={uploading}
      // Nguội / Vào đá: mọi kết quả QC đều chờ thủ kho xác nhận rồi mới nhập kho, chuyển khâu.
      submitColor={defectSplit && outcome === 'all' ? 'error' : undefined}
      submitLabel={
        keeperStage
          ? revising
            ? 'Lưu bản sửa'
            : 'Lưu QC'
          : defectSplit && outcome === 'all'
            ? 'Lưu QC & chốt Lỗi'
            : revising
            ? 'Lưu bản sửa & chuyển khâu'
            : photoOnly
              ? 'Xác nhận & chuyển khâu'
              : 'Lưu cân & chuyển khâu'
      }
      maxWidth="sm"
      onClose={onClose}
      onExited={() => undefined}
    >
      {entry ? (
        <Box sx={{ mt: 1, p: 1.25, bgcolor: '#f8f3eb', borderRadius: 1 }}>
          <Typography variant="body2">
            Thợ <b>{entry.craftsmanName}</b> · giao lúc {formatDateShort(entry.handedAt)} bởi {entry.handedByName}
          </Typography>
          <Typography variant="body2">
            SL giao: <b>{entry.handedQty ?? '—'}</b> ·{' '}
            {btpWeight && !stoneStage ? 'TL BTP (bạc + đá) giao' : 'TL bạc giao'}:{' '}
            <b>{entry.handedSilverWeight ? formatQty(entry.handedSilverWeight) : '—'}</b> g
          </Typography>
          {entry.stage === 'PLATING' ? (
            <Typography variant="body2" color="text.secondary">
              Khắc, Đánh bóng không cân — hao hụt ở đây tính gộp từ lúc giao Khắc.
            </Typography>
          ) : null}
          {issuedMetal ? (
            <Typography variant="body2">
              Bạc xuất thêm theo yêu cầu: <b>{formatQty(entry.issuedMetalWeight ?? '0')}</b> g → bạc vào khâu{' '}
              <b>{silverInText ? formatQty(silverInText) : '—'}</b> g
            </Typography>
          ) : null}
          {stoneStage ? (
            <>
              <Typography variant="body2">
                Đá giao: <b>{entry.handedStoneCount ?? '—'}</b> viên ·{' '}
                <b>{formatCt(entry.handedStoneWeight)}</b>
                {entry.issuedStoneCount ? (
                  <>
                    {' '}
                    · xuất thêm <b>{entry.issuedStoneCount}</b> viên
                    {entry.issuedStoneWeight ? ` (${formatCt(entry.issuedStoneWeight)})` : ''}
                  </>
                ) : null}
              </Typography>
              <Typography variant="body2">
                Đá gắn:{' '}
                {stoneSet ? (
                  <>
                    <b>{formatCt(stoneSet.gram)}</b> (= <b>{formatQty(String(stoneSet.gram))}</b> g) ·{' '}
                    {STONE_SET_SOURCE_LABEL[stoneSet.source]}
                  </>
                ) : (
                  '—'
                )}
              </Typography>
              <Typography variant="body2">
                BTP dự kiến (bạc vào khâu + đá gắn):{' '}
                <b>{silverLimit != null ? formatQty(String(silverLimit)) : '—'}</b> g — cân lại cả cụm, ghi đúng số cân thực tế
              </Typography>
              {stone3dWarning ? <Stone3dMismatchAlert mismatch={stone3dWarning} /> : null}
            </>
          ) : null}
        </Box>
      ) : null}

      <FormRow columns={1}>
        <TextInput label="Người QC" value={operatorName} readOnly />
      </FormRow>


      {defectSplit ? (
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>
            Kết quả QC
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={outcome}
            onChange={(_, next: QcOutcome | null) => next && chooseOutcome(next)}
          >
            {QC_OUTCOMES.map((option) => (
              <ToggleButton
                key={option.value}
                value={option.value}
                color={option.color}
                sx={{ fontWeight: 700, textTransform: 'none', py: 1 }}
              >
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      ) : null}

      {/* Đá thừa nhập trước số lượng / TL sản phẩm đạt: QC cân gói đá thừa rồi mới cân cả cụm. */}
      {weighedStones.length || legacyStones.length ? (
        <Box sx={{ p: 1.25, border: '1px solid #e9e0d4', borderRadius: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            Đá thừa / đá vỡ (cân gói, không có để trống)
          </Typography>
          {weighedStones.map((line, index) => {
            // Ô nhập theo ct, gói cấp lưu theo g.
            const returned = Number(returnedStones[index]?.weight || 0)
            const packCt = Number(gramToCt(line.weight) || 0)
            const preview = stoneReturnPreview(line, returned / CT_PER_GRAM)
            // Mã cấp kèm số viên: QC nhập cả ct thừa lẫn số viên thừa; mã chỉ cấp theo ct chỉ nhập ct.
            const hasCount = line.stoneCount != null
            const countText = returnedStones[index]?.count ?? ''
            const countNum = countText !== '' ? Number(countText) : null
            const brokenCt = Number(returnedStones[index]?.brokenWeight || 0)
            const brokenCountText = returnedStones[index]?.brokenCount ?? ''
            const brokenNum = brokenCountText !== '' ? Number(brokenCountText) : 0
            return (
              <FormRow key={line.materialId} columns={2}>
                <Box sx={{ alignSelf: 'center' }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {[line.sku, line.name].filter(Boolean).join(' · ')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Đang giữ {formatQty(line.qty)} {line.unit}
                    {line.stoneCount != null ? ` · ${line.stoneCount} viên` : ''} · gói {formatCt(line.weight)}
                    {line.extraCount ? ` (gồm ${line.extraCount} lần xin thêm)` : ''}
                    {line.earlyReturnedWeight ? ` · đã trả giữa khâu ${formatCt(line.earlyReturnedWeight)}` : ''}
                  </Typography>
                  <KcsImages images={line.images} title="Ảnh gói đá lúc cấp" />
                </Box>
                <Stack spacing={1}>
                  <FormQtyField<ReturnValues>
                    name={`returnedStones.${index}.weight`}
                    label="TL gói đá thừa (ct)"
                    helperText={
                      preview && returned > 0
                        ? `${preview.returnedCount != null && countNum == null ? `≈ ${preview.returnedCount} viên thừa → ` : ''}xuất ${formatQty(String(preview.usedQty))} ${line.unit}`
                        : `Không thừa → xuất hết ${formatQty(line.qty)} ${line.unit}`
                    }
                    rules={{
                      validate: (value) =>
                        !value ||
                        Number(value) + brokenCt <= packCt + 1e-9 ||
                        (brokenCt > 0
                          ? `Gói thừa + đá vỡ không quá ${formatCt(line.weight)} đã cấp`
                          : `Không quá ${formatCt(line.weight)} đã cấp`),
                    }}
                  />
                  {hasCount ? (
                    <FormTextField<ReturnValues>
                      name={`returnedStones.${index}.count`}
                      label="Số viên đá thừa"
                      type="number"
                      slotProps={{ htmlInput: { min: 0, step: 1 } }}
                      transform={(value) => value.replace(/[^\d]/g, '')}
                      required={returned > 0}
                      helperText={
                        countNum != null && countNum + brokenNum <= line.stoneCount!
                          ? `Đã cấp ${line.stoneCount} viên · gắn ${line.stoneCount! - countNum - brokenNum} viên${brokenNum ? ` · vỡ ${brokenNum}` : ''}`
                          : `Đã cấp ${line.stoneCount} viên — đếm số viên còn thừa`
                      }
                      // `required` đổi theo TL gói thừa — react-hook-form giữ luật cũ, nên luật thật nằm ở validate.
                      rules={{
                        required: false,
                        validate: (value) => {
                          const weight = Number(form.getValues(`returnedStones.${index}.weight`) || 0)
                          if (value === '' || value == null) return weight > 0 ? 'Nhập số viên đá thừa' : true
                          const n = Number(value)
                          if (!Number.isInteger(n) || n < 0) return 'Số viên không hợp lệ'
                          if (n > line.stoneCount!) return `Không quá ${line.stoneCount} viên đã cấp`
                          if (n + brokenNum > line.stoneCount!) {
                            return `Thừa + vỡ không quá ${line.stoneCount} viên đã cấp`
                          }
                          if (n > 0 && weight <= 0) return 'Có viên thừa thì phải cân TL gói thừa'
                          return true
                        },
                      }}
                    />
                  ) : null}
                  <FormRow columns={hasCount ? 2 : 1}>
                    <FormQtyField<ReturnValues>
                      name={`returnedStones.${index}.brokenWeight`}
                      label="Đá vỡ / hỏng (ct)"
                      helperText="Không về kho, không tính là đá gắn — không vỡ để trống"
                      rules={{
                        validate: (value) =>
                          !value ||
                          Number(value) + returned <= packCt + 1e-9 ||
                          `Gói thừa + đá vỡ không quá ${formatCt(line.weight)} đã cấp`,
                      }}
                    />
                    {hasCount ? (
                      <FormTextField<ReturnValues>
                        name={`returnedStones.${index}.brokenCount`}
                        label="Số viên vỡ"
                        type="number"
                        slotProps={{ htmlInput: { min: 0, step: 1 } }}
                        transform={(value) => value.replace(/[^\d]/g, '')}
                        required={brokenCt > 0}
                        rules={{
                          required: false,
                          validate: (value) => {
                            const weight = Number(form.getValues(`returnedStones.${index}.brokenWeight`) || 0)
                            if (value === '' || value == null) return weight > 0 ? 'Nhập số viên vỡ' : true
                            const n = Number(value)
                            if (!Number.isInteger(n) || n < 0) return 'Số viên không hợp lệ'
                            if (n > 0 && weight <= 0) return 'Có viên vỡ thì cân TL đá vỡ'
                            if (n + (countNum ?? 0) > line.stoneCount!) {
                              return `Thừa + vỡ không quá ${line.stoneCount} viên đã cấp`
                            }
                            return true
                          },
                        }}
                      />
                    ) : null}
                  </FormRow>
                </Stack>
              </FormRow>
            )
          })}
          {legacyStones.length ? (
            <FormRow columns={2}>
              <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
                {legacyStones.map((line) => line.sku || line.name).join(', ')} — đếm viên trả (tối đa{' '}
                {legacyStones.reduce((sum, line) => sum + (line.stoneCount ?? 0), 0)})
              </Typography>
              <FormTextField<ReturnValues>
                name="legacyReturnedCount"
                label="Đá trả lại (viên)"
                type="number"
                slotProps={{ htmlInput: { min: 0, step: 1 } }}
                transform={(value) => value.replace(/[^\d]/g, '')}
                rules={{
                  validate: (value) =>
                    Number(value || 0) <= legacyStones.reduce((sum, line) => sum + (line.stoneCount ?? 0), 0) ||
                    'Nhiều hơn số đá đã cấp',
                }}
              />
            </FormRow>
          ) : null}
        </Box>
      ) : null}

      {photoOnly ? (
        <Alert severity="info" sx={{ py: 0.25 }}>
          Khâu {STAGE_LABEL[entry!.stage]} QC chỉ chụp ảnh xác nhận, không cân lại — hao hụt tính gộp ở khâu Đánh bóng.
        </Alert>
      ) : null}

      {defectSplit && outcome === 'all' ? null : (
      <FormRow columns={photoOnly ? 1 : 2}>
        <FormTextField<ReturnValues>
          name="returnedQty"
          label="Số lượng sản phẩm đạt"
          type="number"
          required
          helperText={!defectSplit && entry?.handedQty != null ? `Tối đa ${entry.handedQty} sp đã giao` : undefined}
          slotProps={{ htmlInput: { min: 0, max: entry?.handedQty ?? undefined, step: 1 } }}
          transform={(value) => capAt(entry?.handedQty ?? null)(value.replace(/[^\d]/g, ''))}
          rules={{
            validate: (value) => {
              const qty = Number(value)
              if (!(qty >= 0)) return 'Số lượng sản phẩm đạt không hợp lệ'
              const handed = entry?.handedQty
              if (handed != null && qty > handed) return `Không quá số đã giao (${handed})`
              if (defectSplit && outcome === 'ok' && qty === 0) return 'Đạt 0 sp — chọn "Lỗi toàn bộ"'
              if (!canReportStageDefect(entry?.stage) && handed !== 0 && qty === 0) {
                return `Khâu ${STAGE_LABEL[entry!.stage]} không báo lỗi — nhận lại ít nhất 1 sp`
              }
              return true
            },
          }}
        />
        {photoOnly ? null : (
        <FormQtyField<ReturnValues>
          name="returnedSilverWeight"
          label={btpWeight ? 'Trọng lượng sản phẩm đạt — BTP (bạc + đá) (g)' : 'Trọng lượng sản phẩm đạt (g)'}
          required
          helperText={
            silverLimit != null
              ? `${stoneStage ? 'Dự kiến' : 'Tối đa'} ${formatQty(String(silverLimit))} g`
              : undefined
          }
          rules={silverRules('returnedSilverWeight')}
        />
        )}
      </FormRow>
      )}


      {entry?.defectReportedAt ? (
        <Alert severity="error" sx={{ py: 0.25 }}>
          {entry.defectReportedByName ?? '—'} báo lỗi: {entry.defectNote}
        </Alert>
      ) : null}

      {entry?.pendingRequestCount ? (
        <Alert severity="warning" sx={{ py: 0.25 }}>
          Còn {entry.pendingRequestCount} yêu cầu xuất NVL chưa xử lý.
        </Alert>
      ) : null}

      {defectSplit ? (
        <>
          {defectSection ? (
            <Box sx={{ p: 1.25, border: '1px solid', borderColor: 'error.light', borderRadius: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, color: 'error.main', mb: 1 }}>
                Hàng lỗi
              </Typography>
              {/* Thứ tự theo thao tác thật: đếm → cân → chọn loại lỗi. */}
              <FormRow columns={2}>
                <FormTextField<ReturnValues>
                  name="defectQty"
                  label="Số lượng hàng lỗi"
                  type="number"
                  required
                  readOnly={outcome === 'all'}
                  helperText={outcome === 'all' ? 'Cả lô đã giao' : 'Số đạt tự trừ theo, sửa lại được'}
                  slotProps={{ htmlInput: { min: 1, step: 1 } }}
                  transform={(value) => {
                    const next = value.replace(/[^\d]/g, '')
                    // Gõ số lỗi thì số đạt tự thành phần còn lại (đã giao − lỗi); QC vẫn sửa tay ô đạt được.
                    if (handedQty != null && next !== '') {
                      form.setValue('returnedQty', String(Math.max(0, handedQty - Number(next))), {
                        shouldDirty: true,
                      })
                    }
                    return next
                  }}
                  rules={{
                    validate: (value) => {
                      if (!(Number(value) > 0)) return 'Nhập số lượng hàng lỗi'
                      if (entry?.handedQty != null && Number(returnedQty || 0) + Number(value) > entry.handedQty) {
                        return `Đạt + lỗi không quá ${entry.handedQty} sp đã giao`
                      }
                      if (outcome === 'partial' && Number(returnedQty || 0) === 0) {
                        return 'Không còn hàng đạt — chọn "Lỗi toàn bộ"'
                      }
                      return true
                    },
                  }}
                />
                <FormQtyField<ReturnValues>
                  name="btpRecoveredWeight"
                  label="TL hàng lỗi (g) — về kho NVL"
                  required
                  rules={silverRules('btpRecoveredWeight')}
                />
              </FormRow>
              <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                <FormDefectType<ReturnValues>
                  typeName="defectTypeId"
                  noteName="defectReason"
                  currentId={entry?.defectTypeId}
                />
              </Stack>
            </Box>
          ) : null}
          {outcome !== 'all' && shortQty != null && handedQty != null ? (
            <Typography
              variant="body2"
              sx={{ color: shortQty > 0 ? 'warning.dark' : shortQty < 0 ? 'error.main' : 'text.secondary' }}
            >
              Giao <b>{handedQty}</b> = Đạt <b>{Number(returnedQty || 0)}</b>
              {defectSection ? (
                <>
                  {' '}+ Lỗi <b>{Number(defectQtyValue || 0)}</b>
                </>
              ) : null}
              {shortQty !== 0 ? (
                <>
                  {' '}+ {shortQty > 0 ? 'Thiếu' : 'Vượt'} <b>{Math.abs(shortQty)}</b> sp
                  {shortQty > 0 ? ' (tính hao hụt)' : ''}
                </>
              ) : null}
            </Typography>
          ) : null}
          {onWax ? (
            <Alert severity="info" sx={{ py: 0.25 }}>
              Đơn <b>vào đá trên sáp</b> — không nhập lại S925: hàng lỗi và bạc thừa vào mã Bạc thu hồi (A00189).
            </Alert>
          ) : null}
          <FormRow columns={copperOrder ? 1 : 2}>
            {onWax ? null : (
              <FormQtyField<ReturnValues>
                name="silverRecoveredWeight"
                label={spareLabel}
                rules={silverRules('silverRecoveredWeight')}
              />
            )}
            {gold ? null : (
              <FormQtyField<ReturnValues>
                name="scrapS999Weight"
                label="Nguyên liệu thừa S999 (g)"
                rules={silverRules('scrapS999Weight')}
              />
            )}
            {/* Hàng vào đá trên sáp không được nhập lại S925 — phần thừa vào mã Bạc thu hồi. */}
            {gold ? null : (
              <FormQtyField<ReturnValues>
                name="scrapRecoveredWeight"
                label="Bạc thu hồi thừa (g)"
                helperText="Vào mã A00189, không vào S925"
                rules={silverRules('scrapRecoveredWeight')}
              />
            )}
            {/* Khâu có cấp đồng thì đồng thừa về đúng mã đồng, không lẫn vào bạc / vàng. */}
            {copperOrder ? null : (
              <FormQtyField<ReturnValues>
                name="copperRecoveredWeight"
                label="Đồng thu hồi (g)"
                helperText="Vào mã A00210 (Đồng vàng)"
                rules={silverRules('copperRecoveredWeight')}
              />
            )}
          </FormRow>
          {stockAtQc ? (
            <Typography variant="caption" color="text.secondary">
              {gold
                ? `Lưu là nhập kho NVL: hàng lỗi + ${word} thừa vào "${recoveredName}".`
                : onWax
                  ? 'Lưu là nhập kho NVL: hàng lỗi + bạc thu hồi thừa vào "Bạc thu hồi (A00189)", S999 thừa vào "Bạc S999 thu hồi".'
                  : 'Lưu là nhập kho NVL: hàng lỗi + S925 thừa vào "Bạc nguyên liệu S925 (A00001)", S999 thừa vào "Bạc S999 thu hồi", bạc thu hồi thừa vào "Bạc thu hồi (A00189)".'}
              {outcome === 'all'
                ? ''
                : entry?.stage === 'PLATING'
                  ? ' Hàng đạt nhập kho thành phẩm như cũ.'
                  : ' Hàng đạt chuyển sang Xi.'}
            </Typography>
          ) : null}
        </>
      ) : photoOnly ? null : stockAtQc ? (
        <>
          <FormRow columns={gold ? 2 : 3}>
            <FormQtyField<ReturnValues>
              name="btpRecoveredWeight"
              label="TL hàng lỗi / BTP thu hồi (g)"
              rules={silverRules('btpRecoveredWeight')}
            />
            <FormQtyField<ReturnValues>
              name="silverRecoveredWeight"
              label={spareLabel}
              rules={silverRules('silverRecoveredWeight')}
            />
            {gold ? null : (
              <FormQtyField<ReturnValues>
                name="scrapS999Weight"
                label="Nguyên liệu thừa S999 (g)"
                rules={silverRules('scrapS999Weight')}
              />
            )}
          </FormRow>
          <Typography variant="caption" color="text.secondary">
            {gold
              ? `Lưu là nhập kho NVL: hàng lỗi + ${word} thừa vào "${recoveredName}".`
              : 'Lưu là nhập kho NVL: hàng lỗi + S925 thừa vào "Bạc nguyên liệu S925 (A00001)", S999 thừa vào "Bạc S999 thu hồi".'}
            {entry?.stage === 'PLATING' ? ' Hàng đạt nhập kho thành phẩm như cũ.' : ' Hàng đạt chuyển sang Xi.'}
          </Typography>
        </>
      ) : (
        <FormRow columns={2}>
          <FormQtyField<ReturnValues>
            name="btpRecoveredWeight"
            label="BTP thu hồi (g)"
            rules={silverRules('btpRecoveredWeight')}
          />
          <FormQtyField<ReturnValues>
            name="silverRecoveredWeight"
            label={gold ? `${word[0].toUpperCase()}${word.slice(1)} thu hồi (g)` : 'Bạc S925 thu hồi (g)'}
            rules={silverRules('silverRecoveredWeight')}
          />
        </FormRow>
      )}

      {loss ? (
        <Alert severity={LOSS_SEVERITY[lossLevel]} sx={{ py: 0.25 }}>
          {/* Nguội / Vào đá đã có dòng Giao = Đạt + Lỗi + Thiếu ở trên. */}
          {loss.qty && !defectSplit ? (
            <Typography variant="body2">
              Hao hụt số lượng: <b>{loss.qty.value} sp</b>
              {loss.qty.percent != null ? ` (${loss.qty.percent.toFixed(2)}%)` : ''}

            </Typography>
          ) : null}
          {loss.silver ? (
            <Typography variant="body2">
              {btpWeight ? 'Hao hụt BTP' : 'Hao hụt bạc'}: <b>{formatQty(loss.silver.value.toFixed(4))} g</b>
              {loss.silver.percent != null ? ` (${loss.silver.percent.toFixed(2)}%)` : ''}
              {loss.silver.percent != null && loss.silver.percent > SILVER_LOSS_LIMITS.warn
                ? ` — vượt ${SILVER_LOSS_LIMITS.warn}%`
                : ''}
            </Typography>
          ) : null}
        </Alert>
      ) : null}

      {defectSplit && outcome === 'all' && entry ? (
        <Alert severity="error" sx={{ py: 0.25 }}>
          Lỗi toàn bộ {entry.handedQty ?? ''} sp — phiếu dừng ở khâu {STAGE_LABEL[entry.stage]}
          {keeperStage ? ' sau khi thủ kho xác nhận' : ', chốt Lỗi ngay khi lưu'}, không chuyển khâu tiếp. Hàng lỗi về
          kho NVL, thủ kho tạo phiếu bù cho số lỗi.
        </Alert>
      ) : null}
      {defectSplit && outcome === 'partial' && !keeperStage ? (
        <Alert severity="warning" sx={{ py: 0.25 }}>
          Hàng lỗi về kho NVL ngay khi lưu, thủ kho tạo phiếu bù cho số lỗi.
        </Alert>
      ) : null}
      {allDefect && !defectSplit ? (
        <Alert severity="warning" sx={{ py: 0.25 }}>
          Đạt 0 sp — phiếu chốt Lỗi.
        </Alert>
      ) : null}
      {showDefectReason ? (
        <FormTextField<ReturnValues>
          name="defectReason"
          label="Lý do lỗi"
          required={reasonRequired}
          rules={{
            validate: (value) => (!reasonRequired || String(value ?? '').trim() ? true : 'Ghi lý do lỗi'),
          }}
          multiline
          minRows={1}
          maxRows={4}
        />
      ) : null}
      <FormImageField<ReturnValues>
        name="images"
        label="Ảnh QC làm chứng"
        kind="PRODUCT"
        required
        requiredMessage="QC phải chụp ít nhất một ảnh làm chứng"
        onUploadingChange={setUploading}
        readOnly={saving}
      />
      <FormTextField<ReturnValues> name="note" label="Ghi chú" multiline minRows={2} maxRows={6} />
    </CrudDialogShell>
  )
}

// ---------------------------------------------------------------- Đúc

type CastingValues = { sentDate: string; returnedDate: string }

/** Báo Đúc (đơn chuyển sang Đúc, từ đây mới in phiếu thợ) và ghi ngày Đúc về. */
export function CastingDialog({
  open,
  sentDate,
  returnedDate,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  sentDate: string | null
  returnedDate: string | null
  saving: boolean
  onClose: () => void
  onSave: (payload: CastingPayload) => void
}) {
  const form = useAppForm<CastingValues>({ defaultValues: { sentDate: '', returnedDate: '' } })

  useEffect(() => {
    if (!open) return
    form.reset({
      sentDate: sentDate ?? new Date().toISOString().slice(0, 10),
      returnedDate: returnedDate ?? '',
    })
  }, [open, sentDate, returnedDate, form])

  const title = sentDate ? 'Cập nhật Đúc' : 'Báo Đúc'

  return (
    <CrudDialogShell<CastingValues>
      open={open}
      kind={sentDate ? 'edit' : 'create'}
      titles={{ create: title, edit: title, view: title }}
      form={form}
      onSubmit={(values) =>
        onSave({
          sentDate: values.sentDate,
          returnedDate: values.returnedDate || null,
        })
      }
      saving={saving}
      submitLabel="Lưu"
      maxWidth="xs"
      onClose={onClose}
      onExited={() => undefined}
    >
      {sentDate ? null : (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Đơn chuyển sang Đúc.
        </Typography>
      )}
      <FormRow columns={2} sx={{ mt: 1 }}>
        <FormTextField<CastingValues>
          name="sentDate"
          label="Ngày báo Đúc"
          type="date"
          required
          slotProps={DATE_LABEL}
        />
        <FormTextField<CastingValues>
          name="returnedDate"
          label="Ngày Đúc về"
          type="date"
          slotProps={DATE_LABEL}
          rules={{
            validate: (value, values) =>
              !value || !values.sentDate || value >= values.sentDate || 'Không được trước ngày báo Đúc',
          }}
        />
      </FormRow>
    </CrudDialogShell>
  )
}
