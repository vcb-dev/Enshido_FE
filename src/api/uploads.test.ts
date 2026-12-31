import { afterEach, describe, expect, it, vi } from 'vitest'
import { archiveScale, largeScale, thumbScale } from './imageResize'
import { imageFit, imageRetryUrl, imageThumb } from './uploads'

const ID = '2026/12/0b6f3c1e-7a52-4f0e-9d3a-1c2b3d4e5f60'
const FOLDER = `https://acc.r2.cloudflarestorage.com/enshido/r2/${ID}`
const VIEW = `/api/uploads/images/${ID}`
const CLOUD = 'https://res.cloudinary.com/demo/image/upload/v1/enshido/a.jpg'

describe('địa chỉ ảnh thu nhỏ', () => {
  it('ảnh R2 xem qua backend bằng bản nhỏ / bản lớn có sẵn', () => {
    expect(imageThumb(`${FOLDER}/original.png`, 144)).toBe(`${VIEW}/w320.jpg`)
    expect(imageThumb(`${FOLDER}/original.heic`, 600)).toBe(`${VIEW}/w1600.jpg`)
    expect(imageFit(`${FOLDER}/original.jpg`, 900)).toBe(`${VIEW}/w1600.jpg`)
  })

  it('ảnh cũ trên Cloudinary vẫn đổi cỡ theo địa chỉ như trước', () => {
    expect(imageThumb(CLOUD, 80)).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_fill,w_80,h_80,q_auto,f_auto/v1/enshido/a.jpg',
    )
    expect(imageFit(CLOUD, 900)).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_900,q_auto,f_auto/v1/enshido/a.jpg',
    )
  })

  it('địa chỉ lạ giữ nguyên', () => {
    expect(imageThumb('blob:abc', 80)).toBe('blob:abc')
  })
})

describe('cỡ ảnh lúc tải lên', () => {
  it('không phóng to ảnh nhỏ, bản nhỏ tính theo cạnh ngắn', () => {
    expect(largeScale(800)).toBe(1)
    expect(largeScale(3200)).toBe(0.5)
    expect(thumbScale(640, 4000)).toBe(0.5)
    expect(thumbScale(200, 4000)).toBe(1)
    expect(archiveScale(4000, 6000)).toBe(0.5)
    expect(archiveScale(2000, 1000)).toBe(1)
  })
})

describe('tải lại ảnh lỗi do hết phiên', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const stub = (status: number) => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status })))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('document', { cookie: '' })
    return fetchMock
  }

  it('còn phiên thì cho địa chỉ thử lại, nhiều ảnh lỗi cùng lúc chỉ hỏi phiên một lần', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T01:00:00Z') })
    const fetchMock = stub(200)
    const urls = await Promise.all([1, 2, 3].map(() => imageRetryUrl(`${VIEW}/w320.jpg`)))
    expect(urls).toEqual(Array(3).fill(`${VIEW}/w320.jpg?retry=1`))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('hết hẳn phiên thì thôi, ảnh Cloudinary thì không hỏi phiên', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T02:00:00Z') })
    const fetchMock = stub(401)
    expect(await imageRetryUrl(CLOUD)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await imageRetryUrl(`${VIEW}/w320.jpg`)).toBeNull()
  })
})
