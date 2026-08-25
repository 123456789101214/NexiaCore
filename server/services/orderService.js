import Product from '../models/Product.js';

export async function resolveOrderItems({
  shopId,
  items,
  lookupField,
  session,
  userId = null,
  collectAllStockErrors = false,
}) {
  if (!items || items.length === 0) {
    throw new Error('Cannot create an empty order');
  }

  const lookupValues = items.map((item) => item.lookupValue);
  const products = await Product.find({
    [lookupField]: { $in: lookupValues },
    shopId,
  }).session(session);

  if (products.length !== items.length) {
    throw new Error('Some products are invalid or unauthorized');
  }

  const productsByLookup = new Map(
    products.map((p) => [String(p[lookupField]), p])
  );

  let totalAmount = 0;
  let totalProfit = 0;
  const processedItems = [];
  const productOperations = [];
  const stockMovementsBase = [];
  const insufficientStock = [];

  for (const item of items) {
    const product = productsByLookup.get(String(item.lookupValue));

    if (product.stock < item.quantity) {
      if (collectAllStockErrors) {
        insufficientStock.push({
          lookupValue: item.lookupValue,
          productName: product.name,
          requested: item.quantity,
          available: product.stock,
        });
        continue;
      }
      throw new Error(`Insufficient stock for ${product.name}. Current: ${product.stock}`);
    }

    let actualSellingPrice = product.price;
    if (product.discount?.isActive) {
      actualSellingPrice = product.discount.discountedPrice;
    }

    const itemProfit = (actualSellingPrice - product.buyingPrice) * item.quantity;
    totalProfit += itemProfit;
    totalAmount += actualSellingPrice * item.quantity;

    processedItems.push({
      productId: product._id,
      name: product.name,
      quantity: item.quantity,
      price: actualSellingPrice,
      buyingPrice: product.buyingPrice,
      subTotal: actualSellingPrice * item.quantity,
    });

    productOperations.push({
      updateOne: {
        filter: { _id: product._id, shopId, stock: { $gte: item.quantity } },
        update: { $inc: { stock: -item.quantity } },
      },
    });

    // orderService.js — resolveOrderItems, inside the stockMovementsBase.push() call
    stockMovementsBase.push({
      shopId,
      productId: product._id,
      type: 'sale',
      quantity: item.quantity,
      balanceAfter: product.stock - item.quantity,
      userId,
      source: userId ? 'pos' : 'storefront',
      note: `Sale — ${product.name} (${item.quantity} units)`,
    });
  }

  if (collectAllStockErrors && insufficientStock.length > 0) {
    const err = new Error('Some items are out of stock');
    err.code = 'INSUFFICIENT_STOCK';
    err.affectedItems = insufficientStock;
    throw err;
  }

  return { processedItems, productOperations, stockMovementsBase, totalAmount, totalProfit };
}

export async function deductStockAtomically({ productOperations, expectedCount, session }) {
  const bulkResult = await Product.bulkWrite(productOperations, { session });
  if (bulkResult.modifiedCount !== expectedCount) {
    const err = new Error('Concurrency conflict: stock changed during checkout. Please try again.');
    err.code = 'STOCK_CONFLICT';
    throw err;
  }
}

export function generateOrderNumber(prefix, shopId) {
  const shopFragment = shopId.toString().slice(-4).toUpperCase();
  const randomSuffix = Math.floor(Math.random() * 900) + 100;
  return `${prefix}-${shopFragment}-${Date.now()}-${randomSuffix}`;
}