import mongoose from 'mongoose';
const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
        name: String,
        price: Number,
        image: String,
        qty: Number,
      },
    ],
    address: {
      fullName: { type: String, required: true },
      phone: { type: String, required: true },
      line: { type: String, required: true },
      city: { type: String, required: true },
      pincode: { type: String, required: true },
    },
    total: { type: Number, required: true },
    paymentMethod: { type: String, enum: ['Cash on delivery', 'Razorpay'], default: 'Cash on delivery' },
    paymentStatus: { type: String, enum: ['Pending', 'Processing', 'Paid'], default: 'Pending' },
    razorpayOrderId: { type: String, sparse: true, index: true },
    razorpayPaymentId: String,
    confirmationEmailSent: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['Awaiting payment', 'Placed', 'Shipped', 'Delivered', 'Cancelled', 'Payment issue'],
      default: 'Placed',
    },
    statusHistory: [
      {
        status: {
          type: String,
          enum: ['Awaiting payment', 'Placed', 'Shipped', 'Delivered', 'Cancelled', 'Payment issue'],
          required: true,
        },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);
export default mongoose.model('Order', orderSchema);
