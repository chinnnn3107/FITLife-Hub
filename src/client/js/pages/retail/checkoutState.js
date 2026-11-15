// Keeps the exact request/key across uncertain network results. No pricing on the client.
export class CheckoutState {
  constructor(keyFactory=()=>crypto.randomUUID()) {this.lines=[];this.draft=null;this.pending=null;this.keyFactory=keyFactory;}
  invalidate() {if(this.pending)throw new Error('CHECKOUT_PENDING');this.draft=null;}
  add(line) {this.invalidate();this.lines.push({...line});}
  remove(index) {this.invalidate();this.lines.splice(index,1);}
  setDraft(draft) {this.draft=draft;}
  request(customer,paymentMethod,discountAmount) {
    if(this.pending)return this.pending;
    if(!this.draft)throw new Error('PREVIEW_REQUIRED');
    this.pending={key:this.keyFactory(),body:structuredClone({...customer,paymentMethod,discountAmount,expectedTotalAmount:this.draft.totalAmount,lines:this.lines})};
    return this.pending;
  }
  failed(uncertain) {if(!uncertain){this.pending=null;this.draft=null;}}
  completed() {this.pending=null;this.draft=null;this.lines=[];}
}
