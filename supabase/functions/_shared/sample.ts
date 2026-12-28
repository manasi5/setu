// A made-up rejection, so a new user can try every step without their own papers.
export const SAMPLE = {
  customer: 'Sample customer (Axle Works)',
  notice: `Subject: Lot rejection, flange lot FL-2291

Dear Supplier,

The lot below was rejected at our incoming inspection.

Part name: Flange, 6 hole
Part number: AX-4471-B
Lot number: FL-2291
Quantity received: 2,400
Quantity rejected: 1
Inspection date: 24/12/2026
Defect: Bore diameter 42.08 mm against 42.00 +0.05/-0.00 mm

5 pieces were checked and 1 was found out of tolerance. The complete lot is on hold.

Please send your root cause and corrective action within 5 working days. "Operator mistake" will not be accepted as a root cause.

Incoming Quality`,
}
