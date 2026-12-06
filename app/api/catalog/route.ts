import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { requirePermission } from '@/lib/auth/permissions'
import { getPrismaClient } from '@/lib/db/prisma'
import { DEFAULT_PRODUCT_UNITS, isValidUnitConversionFactor } from '@/lib/product-units'

const DEFAULT_CATEGORIES = ['Sembako', 'Minuman', 'Produk segar', 'Roti & bakery', TOSCO_CATEGORY]
const DEFAULT_WAREHOUSE_CODE = 'MAIN'

const productSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(120),
  price: z.number().finite().positive().max(999999999999),
  cost: z.number().finite().nonnegative().max(999999999999),
  stock: z.number().finite().nonnegative().max(999999999).refine(value => Math.round(value * 1000) === value * 1000),
  min: z.number().finite().nonnegative().max(999999999).refine(value => Math.round(value * 1000) === value * 1000),
  unit: z.string().trim().min(1).max(80),
  purchaseUnits: z.array(z.object({ name: z.string().trim().min(1).max(80), factor: z.number().finite() })).max(20).default([]),
  saleUnits: z.array(z.object({ name: z.string().trim().min(1).max(80), factor: z.number().finite(), price: z.number().finite().positive().max(999999999999) })).max(20).default([]),
})

const masterSchema = z.object({ name: z.string().trim().min(1).max(120), kind: z.enum(['category', 'unit']) })

async function ensureCatalogDefaults(storeId: string) {
  const prisma = getPrismaClient()
  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((name, sortOrder) => ({ storeId, name, sortOrder })),
    skipDuplicates: true,
  })
  await prisma.unit.createMany({
    data: DEFAULT_PRODUCT_UNITS.map(name => ({ storeId, name })),
    skipDuplicates: true,
  })
  return prisma.warehouse.upsert({
    where: { storeId_code: { storeId, code: DEFAULT_WAREHOUSE_CODE } },
    create: { storeId, code: DEFAULT_WAREHOUSE_CODE, name: 'Gudang Utama' },
    update: { isActive: true },
    select: { id: true },
  })
}

function stockAdjustmentNo() {
  return `INIT-${Date.now()}-${randomUUID().slice(0, 8)}`
}

export async function GET(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    const mode = new URL(request.url).searchParams.get('mode')
    const actor = await requirePermission(mode === 'pos' ? PERMISSIONS.posSearch : mode === 'catalog' ? PERMISSIONS.catalogView : PERMISSIONS.productsView)
    const prisma = getPrismaClient()
    const defaultWarehouse = await ensureCatalogDefaults(actor.storeId)
    const activeSession = mode === 'pos'
      ? await prisma.cashSession.findFirst({ where: { storeId: actor.storeId, userId: actor.id, status: 'OPEN' }, orderBy: { openedAt: 'desc' }, select: { warehouseId: true } })
      : null
    const warehouseId = activeSession?.warehouseId ?? defaultWarehouse.id
    const [categories, units, rows] = await Promise.all([
      prisma.category.findMany({ where: { storeId: actor.storeId, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { name: true } }),
      prisma.unit.findMany({ where: { storeId: actor.storeId, isActive: true }, orderBy: { name: 'asc' }, select: { name: true } }),
      prisma.product.findMany({
        where: { storeId: actor.storeId, isActive: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true, name: true, sku: true, salePrice: true, hpp: true, minimumStock: true,
          category: { select: { name: true } }, baseUnit: { select: { name: true } },
          purchaseUnits: { where: { isActive: true }, select: { unit: { select: { name: true } }, factorToBase: true } },
          saleUnits: { where: { isActive: true }, select: { unit: { select: { name: true } }, factorToBase: true, salePrice: true } },
          stockBalances: { where: { warehouseId }, select: { quantity: true } },
        },
      }),
    ])
    return apiSuccess({
      categories: categories.map(item => item.name),
      units: units.map(item => item.name),
      products: rows.map(product => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        category: product.category.name,
        price: Number(product.salePrice),
        cost: mode === 'products' ? Number(product.hpp) : 0,
        stock: Number(product.stockBalances[0]?.quantity ?? 0),
        min: Number(product.minimumStock),
        status: true,
        color: 'rice',
        unit: product.baseUnit.name,
        purchaseUnits: product.purchaseUnits.map(item => ({ name: item.unit.name, factor: Number(item.factorToBase) })),
        saleUnits: product.saleUnits.map(item => ({ name: item.unit.name, factor: Number(item.factorToBase), price: Number(item.salePrice) })),
      })),
    })
  })
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const input = await parseJsonBody(request, z.discriminatedUnion('kind', [
      productSchema.extend({ kind: z.literal('product') }),
      masterSchema,
    ]))
    const actor = await requirePermission(input.kind === 'product'
      ? (input.id ? PERMISSIONS.productsUpdate : PERMISSIONS.productsCreate)
      : input.kind === 'category' ? PERMISSIONS.catalogCreate : PERMISSIONS.catalogCreate)
    const prisma = getPrismaClient()

    if (input.kind !== 'product') {
      const existing = input.kind === 'category'
        ? await prisma.category.findFirst({ where: { storeId: actor.storeId, name: { equals: input.name, mode: 'insensitive' } }, select: { id: true } })
        : await prisma.unit.findFirst({ where: { storeId: actor.storeId, name: { equals: input.name, mode: 'insensitive' } }, select: { id: true } })
      if (existing) throw new ApiError(409, 'MASTER_ALREADY_EXISTS', 'Data master dengan nama tersebut sudah ada.')
      if (input.kind === 'category') {
        await prisma.category.create({ data: { storeId: actor.storeId, name: input.name } })
      } else {
        await prisma.unit.create({ data: { storeId: actor.storeId, name: input.name } })
      }
      return apiSuccess({ name: input.name }, 201)
    }

    const convertedUnits = input.purchaseUnits.map(item => ({ ...item, name: item.name.trim() }))
    const normalizedUnits = convertedUnits.map(item => item.name.toLocaleLowerCase('id-ID'))
    const convertedSaleUnits = input.saleUnits.map(item => ({ ...item, name: item.name.trim() }))
    const normalizedSaleUnitNames = convertedSaleUnits.map(item => item.name.toLocaleLowerCase('id-ID'))
    if (convertedSaleUnits.some(item => !isValidUnitConversionFactor(item.factor) || item.name.toLocaleLowerCase('id-ID') === input.unit.toLocaleLowerCase('id-ID')) || new Set(normalizedSaleUnitNames).size !== normalizedSaleUnitNames.length) {
      throw new ApiError(400, 'INVALID_SALE_UNITS', 'Satuan jual dan faktor konversi harus valid dan unik.')
    }
    if (convertedUnits.some(item => !isValidUnitConversionFactor(item.factor) || item.name.toLocaleLowerCase('id-ID') === input.unit.toLocaleLowerCase('id-ID')) || new Set(normalizedUnits).size !== normalizedUnits.length) {
      throw new ApiError(400, 'INVALID_PURCHASE_UNITS', 'Satuan kemasan dan faktor konversi harus valid dan unik.')
    }

    const defaultWarehouse = await ensureCatalogDefaults(actor.storeId)
    const result = await prisma.$transaction(async tx => {
      const category = await tx.category.findFirst({ where: { storeId: actor.storeId, name: input.category, isActive: true }, select: { id: true } })
      if (!category) throw new ApiError(400, 'CATEGORY_NOT_FOUND', 'Kategori tidak tersedia di katalog toko.')
      const baseUnit = await tx.unit.findFirst({ where: { storeId: actor.storeId, name: input.unit, isActive: true }, select: { id: true } })
      if (!baseUnit) throw new ApiError(400, 'UNIT_NOT_FOUND', 'Satuan dasar tidak tersedia di katalog toko.')
      const purchaseUnitRows = await Promise.all(convertedUnits.map(async item => {
        const unit = await tx.unit.findFirst({ where: { storeId: actor.storeId, name: item.name, isActive: true }, select: { id: true } })
        if (!unit) throw new ApiError(400, 'UNIT_NOT_FOUND', `Satuan kemasan ${item.name} belum terdaftar.`)
        return { unitId: unit.id, factorToBase: item.factor }
      }))
      const saleUnitRows = await Promise.all(convertedSaleUnits.map(async item => {
        const unit = await tx.unit.findFirst({ where: { storeId: actor.storeId, name: item.name, isActive: true }, select: { id: true } })
        if (!unit) throw new ApiError(400, 'UNIT_NOT_FOUND', `Satuan jual ${item.name} belum terdaftar.`)
        return { unitId: unit.id, factorToBase: item.factor, salePrice: item.price }
      }))
      const duplicateSku = await tx.product.findFirst({ where: { storeId: actor.storeId, isActive: true, sku: { equals: input.sku, mode: 'insensitive' }, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } })
      if (duplicateSku) throw new ApiError(409, 'SKU_IN_USE', 'SKU sudah digunakan produk lain.')

      if (input.id) {
        const existing = await tx.product.findFirst({ where: { id: input.id, storeId: actor.storeId, isActive: true }, select: { id: true, baseUnitId: true } })
        if (!existing) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.')
        if (existing.baseUnitId !== baseUnit.id) throw new ApiError(400, 'BASE_UNIT_IMMUTABLE', 'Satuan dasar tidak dapat diubah setelah produk dibuat.')
        const updated = await tx.product.update({
          where: { id: existing.id },
          data: { name: input.name, sku: input.sku, categoryId: category.id, salePrice: input.price, hpp: input.cost, minimumStock: input.min },
          select: { id: true },
        })
        await tx.productPurchaseUnit.updateMany({ where: { storeId: actor.storeId, productId: existing.id }, data: { isActive: false } })
        await tx.productSaleUnit.updateMany({ where: { storeId: actor.storeId, productId: existing.id }, data: { isActive: false } })
        for (const item of saleUnitRows) {
          await tx.productSaleUnit.upsert({
            where: { storeId_productId_unitId: { storeId: actor.storeId, productId: existing.id, unitId: item.unitId } },
            create: { storeId: actor.storeId, productId: existing.id, ...item },
            update: { factorToBase: item.factorToBase, salePrice: item.salePrice, isActive: true },
          })
        }
        for (const item of purchaseUnitRows) {
          await tx.productPurchaseUnit.upsert({
            where: { storeId_productId_unitId: { storeId: actor.storeId, productId: existing.id, unitId: item.unitId } },
            create: { storeId: actor.storeId, productId: existing.id, ...item },
            update: { factorToBase: item.factorToBase, isActive: true },
          })
        }
        return updated
      }

      const product = await tx.product.create({
        data: {
          storeId: actor.storeId, categoryId: category.id, sku: input.sku, name: input.name,
          baseUnitId: baseUnit.id, salePrice: input.price, hpp: input.cost, minimumStock: input.min,
          createdByUserId: actor.id,
          purchaseUnits: { create: purchaseUnitRows.map(item => ({ unitId: item.unitId, factorToBase: item.factorToBase })) },
          saleUnits: { create: saleUnitRows.map(item => ({ unitId: item.unitId, factorToBase: item.factorToBase, salePrice: item.salePrice })) },
        },
        select: { id: true },
      })
      if (input.stock > 0) {
        const warehouse = defaultWarehouse
        const adjustment = await tx.inventoryAdjustment.create({
          data: {
            storeId: actor.storeId, adjustmentNo: stockAdjustmentNo(), warehouseId: warehouse.id,
            status: 'POSTED', reason: 'Stok awal produk', note: 'Stok awal saat produk dibuat.',
            createdByUserId: actor.id, postedAt: new Date(), idempotencyKey: `initial-product-stock:${product.id}`,
          },
          select: { id: true },
        })
        const adjustmentItem = await tx.inventoryAdjustmentItem.create({
          data: { storeId: actor.storeId, adjustmentId: adjustment.id, productId: product.id, systemQuantity: 0, countedQuantity: input.stock, quantityDelta: input.stock, hppSnapshot: input.cost },
          select: { id: true },
        })
        const ledger = await tx.stockLedger.create({
          data: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id, quantityDelta: input.stock, movementType: 'ADJUSTMENT', unitCostSnapshot: input.cost, reason: 'Stok awal produk', createdByUserId: actor.id },
          select: { id: true },
        })
        await tx.ledgerAdjustmentSource.create({ data: { storeId: actor.storeId, ledgerId: ledger.id, inventoryAdjustmentItemId: adjustmentItem.id, productId: product.id } })
        await tx.stockBalance.create({ data: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id, quantity: input.stock } })
      }
      return product
    }, { isolationLevel: 'Serializable' })

    return apiSuccess({ id: result.id }, input.id ? 200 : 201)
  })
}

export async function DELETE(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const input = await parseJsonBody(request, z.union([masterSchema, z.object({ kind: z.literal('product'), id: z.string().uuid() })]))
    const actor = await requirePermission(input.kind === 'product' ? PERMISSIONS.productsDelete : PERMISSIONS.catalogDelete)
    const prisma = getPrismaClient()
    if (input.kind === 'product') {
      const result = await prisma.product.updateMany({ where: { storeId: actor.storeId, id: input.id, isActive: true }, data: { isActive: false } })
      if (!result.count) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.')
      return apiSuccess({ id: input.id })
    } else if (input.kind === 'category') {
      const category = await prisma.category.findFirst({ where: { storeId: actor.storeId, name: input.name, isActive: true }, select: { id: true } })
      if (!category) throw new ApiError(404, 'MASTER_NOT_FOUND', 'Kategori tidak ditemukan.')
      const productCount = await prisma.product.count({ where: { storeId: actor.storeId, categoryId: category.id, isActive: true } })
      if (productCount) throw new ApiError(409, 'CATEGORY_IN_USE', 'Kategori yang masih digunakan produk tidak dapat dihapus.')
      await prisma.category.update({ where: { id: category.id }, data: { isActive: false } })
    } else {
      const unit = await prisma.unit.findFirst({ where: { storeId: actor.storeId, name: input.name, isActive: true }, select: { id: true } })
      if (!unit) throw new ApiError(404, 'MASTER_NOT_FOUND', 'Satuan tidak ditemukan.')
      const baseUnitCount = await prisma.product.count({ where: { storeId: actor.storeId, baseUnitId: unit.id, isActive: true } })
      const purchaseUnitCount = await prisma.productPurchaseUnit.count({ where: { storeId: actor.storeId, unitId: unit.id, isActive: true } })
      const saleUnitCount = await prisma.productSaleUnit.count({ where: { storeId: actor.storeId, unitId: unit.id, isActive: true } })
      if (baseUnitCount || purchaseUnitCount || saleUnitCount) throw new ApiError(409, 'UNIT_IN_USE', 'Satuan yang masih digunakan produk tidak dapat dihapus.')
      await prisma.unit.update({ where: { id: unit.id }, data: { isActive: false } })
    }
    return apiSuccess({ name: input.name })
  })
}
