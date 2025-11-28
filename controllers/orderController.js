// controllers/orderController.js - FINAL FIX WITH ROBUST ERROR HANDLING
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import Cart from "../models/Cart.js";
import crypto from "crypto";
import razorpayInstance from "../config/razorpay.js";

// Generate unique order ID
const generateOrderId = () => {
  const timestamp = Date.now().toString().slice(-8);
  const randomNum = Math.floor(10000 + Math.random() * 90000);
  return `CKT_${timestamp}_${randomNum}`;
};

// @desc    Place a new order
// @route   POST /api/orders/place
// @access  Private
export const placeOrder = async (req, res) => {
  try {
    const { userId, items, totalAmount, paymentMethod, shippingAddress } = req.body;

    if (!userId || !items || items.length === 0 || !totalAmount || !shippingAddress) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const { street, village, district, state, pincode, country } = shippingAddress;
    if (!street || !village || !district || !state || !pincode || !country) {
      return res.status(400).json({ message: "Incomplete shipping address" });
    }

    for (const item of items) {
      const productId = item.id || item.productId;
      
      if (!productId) {
        console.error("❌ Item missing ID:", item);
        return res.status(400).json({ 
          message: `Product ID missing for item: ${item.title}` 
        });
      }

      console.log("🔍 Looking for product with id:", productId);
      const product = await Product.findOne({ id: productId });

      if (!product) {
        console.error("❌ Product not found:", productId);
        return res.status(404).json({ 
          message: `Product not found: ${item.title}` 
        });
      }

      console.log("✅ Found product:", product.title);

      if (!product.stockDetails || !product.stockDetails.get(item.selectedSize)) {
        return res.status(400).json({ 
          message: `Size ${item.selectedSize} not available for ${product.title}` 
        });
      }

      const sizeStock = product.stockDetails.get(item.selectedSize);
      const colorStock = sizeStock.get(item.selectedColor);
      
      if (!colorStock) {
        return res.status(400).json({ 
          message: `Color ${item.selectedColor} not available for ${product.title}` 
        });
      }

      const availableQuantity = parseInt(colorStock.quantity, 10) || 0;

      if (availableQuantity < item.quantity) {
        return res.status(400).json({ 
          message: `Insufficient stock for ${product.title}. Available: ${availableQuantity}, Requested: ${item.quantity}` 
        });
      }

      const newQuantity = availableQuantity - item.quantity;
      colorStock.quantity = newQuantity;
      sizeStock.set(item.selectedColor, colorStock);
      product.stockDetails.set(item.selectedSize, sizeStock);

      if (newQuantity === 0) {
        product.stock = "Out of Stock";
      } else if (newQuantity < 5) {
        product.stock = "Low Stock";
      }

      await product.save();
      console.log(`✅ Updated stock for ${product.title}: ${availableQuantity} -> ${newQuantity}`);
    }

    const orderId = generateOrderId();
    const userEmail = req.body.userEmail || req.user?.email || "N/A";
    const userName = req.body.userName || req.user?.name || "Customer";

    const newOrder = new Order({
      orderId,
      userId,
      userEmail,
      userName,
      items,
      totalAmount,
      paymentMethod: paymentMethod || "online",
      shippingAddress,
      status: "Order Placed",
      statusHistory: [
        {
          status: "Order Placed",
          timestamp: new Date(),
          note: "Order placed by user",
        },
      ],
    });

    await newOrder.save();
    console.log("✅ Order created successfully:", orderId);

    await Cart.findOneAndUpdate(
      { userId },
      { items: [], totalPrice: 0 },
      { new: true }
    );
    console.log("✅ Cart cleared for user:", userId);

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      orderId,
      order: newOrder,
    });

  } catch (error) {
    console.error("❌ Error placing order:", error);
    res.status(500).json({ 
      message: "Failed to place order", 
      error: error.message 
    });
  }
};

// @desc    Get all orders for a user
// @route   GET /api/orders/user/:userId
// @access  Private
export const getUserOrders = async (req, res) => {
  try {
    const { userId } = req.params;
    const orders = await Order.find({ userId }).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    console.error("❌ Error fetching orders:", error);
    res.status(500).json({ 
      message: "Failed to fetch orders", 
      error: error.message 
    });
  }
};

// @desc    Get single order by ID
// @route   GET /api/orders/:orderId
// @access  Private
export const getOrderById = async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findOne({ orderId });

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    console.error("❌ Error fetching order:", error);
    res.status(500).json({ 
      message: "Failed to fetch order", 
      error: error.message 
    });
  }
};

// ✅ ULTIMATE FIX: Cancel order with detailed logging and error handling
// @desc    Cancel an order
// @route   PATCH /api/orders/:orderId/cancel
// @access  Private
export const cancelOrder = async (req, res) => {
  try {
    console.log('=================================');
    console.log('🔴 CANCEL ORDER REQUEST RECEIVED');
    console.log('=================================');
    
    const { orderId } = req.params;
    console.log('📋 Order ID from URL params:', orderId);
    console.log('📋 Params object:', req.params);
    console.log('📋 Body:', req.body);
    
    if (!orderId) {
      console.error('❌ No orderId provided in params');
      return res.status(400).json({ message: "Order ID is required" });
    }
    
    console.log('🔍 Searching for order with orderId:', orderId);
    const order = await Order.findOne({ orderId: orderId });
    
    if (!order) {
      console.error('❌ Order NOT FOUND with orderId:', orderId);
      
      // Try to find if order exists with different field
      const allOrders = await Order.find({}).limit(5);
      console.log('📦 Sample orders in database:', allOrders.map(o => ({ 
        _id: o._id, 
        orderId: o.orderId 
      })));
      
      return res.status(404).json({ 
        message: "Order not found",
        searchedOrderId: orderId,
        hint: "Check if orderId exists in database"
      });
    }

    console.log('✅ Order FOUND:', {
      _id: order._id,
      orderId: order.orderId,
      status: order.status,
      userId: order.userId
    });

    if (order.status === "Cancelled") {
      console.log('⚠️ Order already cancelled');
      return res.status(400).json({ message: "Order already cancelled" });
    }

    if (order.status === "Shipped" || order.status === "Delivered") {
      console.log('⚠️ Cannot cancel shipped/delivered order');
      return res.status(400).json({ 
        message: "Cannot cancel order that has been shipped or delivered" 
      });
    }

    console.log('🔄 Restoring stock for order items...');
    for (const item of order.items) {
      const productId = item.id || item.productId;
      const product = await Product.findOne({ id: productId });
      
      if (product && product.stockDetails) {
        const sizeStock = product.stockDetails.get(item.selectedSize);
        if (sizeStock) {
          const colorStock = sizeStock.get(item.selectedColor);
          if (colorStock) {
            const currentQty = parseInt(colorStock.quantity, 10) || 0;
            const newQty = currentQty + item.quantity;
            colorStock.quantity = newQty;
            sizeStock.set(item.selectedColor, colorStock);
            product.stockDetails.set(item.selectedSize, sizeStock);
            
            if (newQty > 0) {
              product.stock = newQty < 5 ? "Low Stock" : "In Stock";
            }

            await product.save();
            console.log(`✅ Restored stock for ${product.title}: ${currentQty} -> ${newQty}`);
          }
        }
      }
    }

    console.log('🔄 Updating order status to Cancelled...');
    order.status = "Cancelled";
    order.statusHistory.push({
      status: "Cancelled",
      timestamp: new Date(),
      note: "Order cancelled by user",
    });

    await order.save();
    console.log('✅ Order cancelled successfully:', orderId);
    console.log('=================================');

    res.status(200).json({
      success: true,
      message: "Order cancelled successfully",
      order,
    });
    
  } catch (error) {
    console.error("=================================");
    console.error("❌ ERROR IN CANCEL ORDER:");
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    console.error("=================================");
    
    res.status(500).json({ 
      message: "Failed to cancel order", 
      error: error.message,
      details: error.stack
    });
  }
};

// ✅ ULTIMATE FIX: Update order status with detailed logging
// @desc    Update order status (Admin)
// @route   PATCH /api/orders/:orderId/status
// @access  Private/Admin
export const updateOrderStatus = async (req, res) => {
  try {
    console.log('=================================');
    console.log('🔄 UPDATE STATUS REQUEST RECEIVED');
    console.log('=================================');
    
    const { orderId } = req.params;
    const { status, note } = req.body;
    
    console.log('📋 Order ID from URL params:', orderId);
    console.log('📋 Params object:', req.params);
    console.log('📋 Request body:', { status, note });
    
    if (!orderId) {
      console.error('❌ No orderId provided in params');
      return res.status(400).json({ message: "Order ID is required" });
    }
    
    if (!status) {
      console.error('❌ No status provided in body');
      return res.status(400).json({ message: "Status is required" });
    }

    const validStatuses = [
      "Order Placed", 
      "Processing", 
      "Confirmed", 
      "Packed", 
      "Shipped", 
      "Out for Delivery", 
      "Delivered", 
      "Cancelled"
    ];
    
    if (!validStatuses.includes(status)) {
      console.error('❌ Invalid status:', status);
      console.log('Valid statuses are:', validStatuses);
      return res.status(400).json({ 
        message: "Invalid status",
        receivedStatus: status,
        validStatuses: validStatuses
      });
    }

    console.log('🔍 Searching for order with orderId:', orderId);
    const order = await Order.findOne({ orderId: orderId });

    if (!order) {
      console.error('❌ Order NOT FOUND with orderId:', orderId);
      
      // Debug: Show sample orders
      const allOrders = await Order.find({}).limit(5);
      console.log('📦 Sample orders in database:', allOrders.map(o => ({ 
        _id: o._id, 
        orderId: o.orderId,
        status: o.status
      })));
      
      return res.status(404).json({ 
        message: "Order not found",
        searchedOrderId: orderId,
        hint: "Check if orderId exists in database"
      });
    }

    console.log('✅ Order FOUND:', {
      _id: order._id,
      orderId: order.orderId,
      currentStatus: order.status,
      newStatus: status
    });

    console.log('🔄 Updating order status...');
    order.status = status;
    order.statusHistory.push({
      status,
      timestamp: new Date(),
      note: note || `Order status updated to ${status}`,
    });

    const savedOrder = await order.save();
    console.log('✅ Order status updated successfully');
    console.log('📋 Updated order:', {
      orderId: savedOrder.orderId,
      status: savedOrder.status,
      statusHistory: savedOrder.statusHistory
    });
    console.log('=================================');

    res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      order: savedOrder,
    });
    
  } catch (error) {
    console.error("=================================");
    console.error("❌ ERROR IN UPDATE ORDER STATUS:");
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    console.error("=================================");
    
    res.status(500).json({ 
      message: "Failed to update order status", 
      error: error.message,
      details: error.stack
    });
  }
};

// @desc    Create Razorpay order
// @route   POST /api/orders/create-razorpay-order
// @access  Private
export const createRazorpayOrder = async (req, res) => {
  try {
    const { amount, currency = "INR", receipt } = req.body;

    if (!amount) {
      return res.status(400).json({ message: "Amount is required" });
    }

    const amountInPaise = Math.round(amount * 100);

    const options = {
      amount: amountInPaise,
      currency: currency,
      receipt: receipt || `receipt_${Date.now()}`,
      payment_capture: 1,
    };

    const razorpayOrder = await razorpayInstance.orders.create(options);
    console.log("✅ Razorpay order created:", razorpayOrder.id);

    res.status(200).json({
      success: true,
      order: razorpayOrder,
      key_id: process.env.RAZORPAY_KEY_ID,
    });

  } catch (error) {
    console.error("❌ Error creating Razorpay order:", error);
    res.status(500).json({ 
      message: "Failed to create Razorpay order", 
      error: error.message 
    });
  }
};

// @desc    Verify Razorpay payment
// @route   POST /api/orders/verify-payment
// @access  Private
export const verifyRazorpayPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ 
        message: "Missing payment verification parameters" 
      });
    }

    const text = razorpay_order_id + "|" + razorpay_payment_id;
    const generated_signature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(text)
      .digest("hex");

    if (generated_signature === razorpay_signature) {
      console.log("✅ Payment verified successfully");
      
      res.status(200).json({
        success: true,
        message: "Payment verified successfully",
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
      });
    } else {
      console.error("❌ Payment verification failed - Invalid signature");
      
      res.status(400).json({
        success: false,
        message: "Payment verification failed",
      });
    }

  } catch (error) {
    console.error("❌ Error verifying payment:", error);
    res.status(500).json({ 
      message: "Payment verification failed", 
      error: error.message 
    });
  }
};

// @desc    Place order after successful payment
// @route   POST /api/orders/place-with-payment
// @access  Private
export const placeOrderWithPayment = async (req, res) => {
  try {
    const { userId, items, totalAmount, paymentMethod, shippingAddress, paymentDetails } = req.body;

    if (!userId || !items || items.length === 0 || !totalAmount || !shippingAddress) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const { street, village, district, state, pincode, country } = shippingAddress;
    if (!street || !village || !district || !state || !pincode || !country) {
      return res.status(400).json({ message: "Incomplete shipping address" });
    }

    if (paymentMethod === "online" && (!paymentDetails || !paymentDetails.razorpay_payment_id)) {
      return res.status(400).json({ message: "Payment details are required for online payment" });
    }

    for (const item of items) {
      const productId = item.id || item.productId;
      
      if (!productId) {
        return res.status(400).json({ 
          message: `Product ID missing for item: ${item.title}` 
        });
      }

      const product = await Product.findOne({ id: productId });

      if (!product) {
        return res.status(404).json({ 
          message: `Product not found: ${item.title}` 
        });
      }

      if (!product.stockDetails || !product.stockDetails.get(item.selectedSize)) {
        return res.status(400).json({ 
          message: `Size ${item.selectedSize} not available for ${product.title}` 
        });
      }

      const sizeStock = product.stockDetails.get(item.selectedSize);
      const colorStock = sizeStock.get(item.selectedColor);
      
      if (!colorStock) {
        return res.status(400).json({ 
          message: `Color ${item.selectedColor} not available for ${product.title}` 
        });
      }

      const availableQuantity = parseInt(colorStock.quantity, 10) || 0;

      if (availableQuantity < item.quantity) {
        return res.status(400).json({ 
          message: `Insufficient stock for ${product.title}. Available: ${availableQuantity}, Requested: ${item.quantity}` 
        });
      }

      const newQuantity = availableQuantity - item.quantity;
      colorStock.quantity = newQuantity;
      sizeStock.set(item.selectedColor, colorStock);
      product.stockDetails.set(item.selectedSize, sizeStock);

      if (newQuantity === 0) {
        product.stock = "Out of Stock";
      } else if (newQuantity < 5) {
        product.stock = "Low Stock";
      }

      await product.save();
    }

    const orderId = generateOrderId();
    const userEmail = req.body.userEmail || req.user?.email || "N/A";
    const userName = req.body.userName || req.user?.name || "Customer";

    const newOrder = new Order({
      orderId,
      userId,
      userEmail,
      userName,
      items,
      totalAmount,
      paymentMethod: paymentMethod || "online",
      paymentDetails: paymentMethod === "online" ? {
        razorpay_payment_id: paymentDetails.razorpay_payment_id,
        razorpay_order_id: paymentDetails.razorpay_order_id,
        payment_status: "completed",
        paid_at: new Date()
      } : undefined,
      shippingAddress,
      status: "Order Placed",
      statusHistory: [
        {
          status: "Order Placed",
          timestamp: new Date(),
          note: paymentMethod === "online" 
            ? `Order placed with online payment (${paymentDetails.razorpay_payment_id})`
            : "Order placed by user",
        },
      ],
    });

    await newOrder.save();

    await Cart.findOneAndUpdate(
      { userId },
      { items: [], totalPrice: 0 },
      { new: true }
    );

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      orderId,
      order: newOrder,
    });

  } catch (error) {
    console.error("❌ Error placing order:", error);
    res.status(500).json({ 
      message: "Failed to place order", 
      error: error.message 
    });
  }
};

// @desc    Get all orders (Admin)
// @route   GET /api/orders/all
// @access  Private/Admin
export const getAllOrders = async (req, res) => {
  try {
    const orders = await Order.find({}).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    console.error("❌ Error fetching all orders:", error);
    res.status(500).json({ 
      message: "Failed to fetch all orders", 
      error: error.message 
    });
  }
};