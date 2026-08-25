import mongoose from 'mongoose'; // Mandatory for Transactions
import Purchase from '../models/Purchase.js';
import Product from '../models/Product.js';
import Supplier from '../models/Supplier.js';

export const createGRN = async (req, res) => {
//  PRO FIX 1: Starting an ACID Transaction
const session = await mongoose.startSession();
session.startTransaction();

try {
    const { supplierId, invoiceNumber, items, totalAmount, paidAmount, paymentType } = req.body;
    const shopId = req.user.shopId; //  Fixed wrong ID
    const processedBy = req.user._id;

    // Validation
    if (!items || items.length === 0) {
        throw new Error("No items found in GRN");
    }
    if (paidAmount > totalAmount) {
        throw new Error("Paid amount cannot be greater than total amount");
    }

    const balanceAmount = totalAmount - paidAmount;

    // 1. Saving the Purchase (within the Transaction session)
    const newPurchase = new Purchase({
        shopId, supplierId, processedBy, invoiceNumber, items, totalAmount, paidAmount, balanceAmount, paymentType
    });
    await newPurchase.save({ session }); //  Session parameter is mandatory

    // 2. Updating Stock and Price for every item (BulkWrite for Performance)
    //  PRO FIX 2: Using BulkWrite instead of map + Promise.all
    const productOperations = items.map(item => ({
        updateOne: {
            //  PRO FIX 3: Tenant Security - checking shopId is mandatory!
            filter: { _id: item.productId, shopId: shopId },
            update: {
                $inc: { stock: item.quantity }, // Adding to Stock
                $set: { 
                    buyingPrice: item.buyingPrice, 
                    price: item.sellingPrice,
                    ...(item.expiryDate && { expiryDate: item.expiryDate }) // Set expiry date only if it exists
                }
            }
        }
    }));

    const bulkResult = await Product.bulkWrite(productOperations, { session });
    
    if (bulkResult.matchedCount !== items.length) {
        // If some item belongs to a different shop or is deleted, that's correct
        throw new Error("Some products are invalid or unauthorized");
    }

    // 3. Updating the Supplier's debt (Balance)
    if (balanceAmount > 0) {
        const updatedSupplier = await Supplier.findOneAndUpdate(
            { _id: supplierId, shopId: shopId }, //  Tenant Security!
            { $inc: { balance: balanceAmount } },
            { new: true, session }
        );

        if (!updatedSupplier) {
            throw new Error("Supplier not found or unauthorized");
        }
    }

    //  If everything goes well, commit the transaction and write permanently to the database
    await session.commitTransaction();
    session.endSession();

    res.status(201).json({ success: true, message: "GRN Processed and Stock Updated Successfully!" });

} catch (error) {
    //  If something goes wrong, rollback all changes made (Rollback)
    await session.abortTransaction();
    session.endSession();
    
    console.error("GRN Processing Error:", error);
    res.status(400).json({ success: false, error: error.message || 'GRN Processing Failed' });
}
};