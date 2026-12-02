require('dotenv').config();
const express=require('express'), cors=require('cors'), mongoose=require('mongoose'), bcrypt=require('bcryptjs'), jwt=require('jsonwebtoken'), http=require('http'), {Server}=require('socket.io');
const app=express(), server=http.createServer(app), io=new Server(server,{cors:{origin:process.env.CLIENT_ORIGIN||'*'}});
app.use(cors()); app.use(express.json({limit:'3mb'}));
const User=new mongoose.Schema({name:{type:String,required:true},email:{type:String,required:true,unique:true,lowercase:true},password:{type:String,required:true},classrooms:[String],saved:[String],role:{type:String,default:'student'},points:{type:Number,default:0},badges:[String]},{timestamps:true});
const Item=new mongoose.Schema({title:{type:String,required:true},description:{type:String,required:true},category:{type:String,default:'Other'},location:{type:String,required:true},classroom:{type:String,required:true},dateLost:{type:String},dateFound:{type:String},brand:{type:String,default:''},color:{type:String,default:''},estimatedValue:{type:Number,default:0},identificationMarks:{type:String,select:false,default:''},images:[String],isEmergency:{type:Boolean,default:false},emergencyReason:{type:String,default:''},emergencyExpiresAt:{type:Date},status:{type:String,enum:['lost','found','returned'],default:'lost'},owner:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},claimedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'},},{timestamps:true});
const Notification=new mongoose.Schema({user:{type:mongoose.Schema.Types.ObjectId,ref:'User'},text:String,item:{type:mongoose.Schema.Types.ObjectId,ref:'Item'},read:{type:Boolean,default:false}},{timestamps:true});
const Message=new mongoose.Schema({sender:{type:mongoose.Schema.Types.ObjectId,ref:'User'},recipient:{type:mongoose.Schema.Types.ObjectId,ref:'User'},item:{type:mongoose.Schema.Types.ObjectId,ref:'Item'},text:{type:String,default:''},imageUrl:{type:String,default:''},read:{type:Boolean,default:false},delivered:{type:Boolean,default:false}},{timestamps:true});
const models={User:mongoose.model('User',User),Item:mongoose.model('Item',Item),Notification:mongoose.model('Notification',Notification),Message:mongoose.model('Message',Message)};
const {User:U,Item:I,Notification:N,Message:M}=models;
const tokenFor=u=>jwt.sign({id:u._id,role:u.role},process.env.JWT_SECRET||'replace-this-secret', {expiresIn:'7d'});
async function auth(req,res,next){try{const t=(req.headers.authorization||'').replace(/^Bearer /,'');if(!t)throw 0;req.user=await U.findById(jwt.verify(t,process.env.JWT_SECRET||'replace-this-secret').id);if(!req.user)throw 0;next()}catch(e){res.status(401).json({error:'Please log in again.'})}}
const notify=async(userId,text,item)=>{const n=await N.create({user:userId,text,item});io.to(String(userId)).emit('notification',n);};
app.get('/api/health',(req,res)=>res.json({ok:true,service:'ClassFind API',database:mongoose.connection.readyState===1?'connected':'disconnected'}));
app.post('/api/auth/register',async(req,res)=>{try{let {name,email,password}=req.body;if(!name||!email||!password||password.length<8)return res.status(400).json({error:'Name, email and password (8+ characters) are required.'});email=email.trim().toLowerCase();if(await U.findOne({email}))return res.status(409).json({error:'Email already registered.'});let role=(process.env.ADMIN_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).includes(email)?'admin':'student';let u=await U.create({name:name.trim(),email,password:await bcrypt.hash(password,12),role});res.json({token:tokenFor(u),user:{id:u.id,name:u.name,email:u.email,role:u.role,classrooms:u.classrooms}})}catch(e){res.status(500).json({error:'Registration failed.'})}});
app.post('/api/auth/login',async(req,res)=>{try{let u=await U.findOne({email:String(req.body.email||'').trim().toLowerCase()});if(!u||!await bcrypt.compare(req.body.password||'',u.password))return res.status(401).json({error:'Invalid email or password.'});res.json({token:tokenFor(u),user:{id:u.id,name:u.name,email:u.email,role:u.role,classrooms:u.classrooms}})}catch(e){res.status(500).json({error:'Login failed.'})}});
app.get('/api/me',auth,(req,res)=>res.json({id:req.user.id,name:req.user.name,email:req.user.email,role:req.user.role,classrooms:req.user.classrooms,saved:req.user.saved}));
app.get('/api/classrooms',auth,async(req,res)=>res.json(req.user.classrooms));
app.post('/api/classrooms/join',auth,async(req,res)=>{const room=String(req.body.classroom||'').trim();if(!room)return res.status(400).json({error:'Enter a classroom name.'});if(!req.user.classrooms.includes(room))req.user.classrooms.push(room);await req.user.save();res.json(req.user.classrooms)});
app.post('/api/classrooms/leave',auth,async(req,res)=>{req.user.classrooms=req.user.classrooms.filter(r=>r!==req.body.classroom);await req.user.save();res.json(req.user.classrooms)});
app.get('/api/items',auth,async(req,res)=>{let filter={};if(req.query.classroom)filter.classroom=req.query.classroom;if(req.query.status&&['lost','found','returned'].includes(req.query.status))filter.status=req.query.status;const items=await I.find(filter).populate('owner','name email').populate('claimedBy','name').sort({createdAt:-1});res.json(items)});
app.post('/api/items',auth,async(req,res)=>{try{let {title,description,category,location,classroom,dateLost,dateFound,imageUrl,images,status,brand,color,estimatedValue,identificationMarks,isEmergency,emergencyReason}=req.body;if(!title||!description||!location||!classroom)return res.status(400).json({error:'Title, description, location and classroom are required.'});if(imageUrl&&imageUrl.length>1500000)return res.status(413).json({error:'Image too large. Use a smaller image or image URL.'});if(Array.isArray(images)&&(images.length>5||images.some(x=>typeof x!=='string'||x.length>650000)))return res.status(413).json({error:'Upload up to five photos, each under about 450 KB.'});if(identificationMarks&&String(identificationMarks).length>500)return res.status(400).json({error:'Identification details are too long.'});
let item=await I.create({title,description,category,location,classroom,dateLost,dateFound,imageUrl,images:Array.isArray(images)?images.slice(0,5):[],brand,color,estimatedValue:Number(estimatedValue)||0,identificationMarks,isEmergency:!!isEmergency&&status!=='found',emergencyReason:String(emergencyReason||'').slice(0,300),emergencyExpiresAt:isEmergency?new Date(Date.now()+24*60*60*1000):undefined,status:status==='found'?'found':'lost',owner:req.user._id});let recipients=await U.find({classrooms:classroom,_id:{$ne:req.user._id}});for(const r of recipients)await notify(r._id,`New ${item.status} report in ${classroom}: ${title}`,item._id);
 // Basic explainable matching against opposite-status reports
 const opposite=item.status==='lost'?'found':'lost';
 const candidates=await I.find({status:opposite,_id:{$ne:item._id}}).limit(500);
 const norm=v=>String(v||'').toLowerCase();
 const score=other=>{let n=0;if(norm(other.category)===norm(item.category))n+=30;if(item.brand&&norm(other.brand)===norm(item.brand))n+=20;if(item.color&&norm(other.color)===norm(item.color))n+=15;if(norm(other.classroom)===norm(item.classroom))n+=15;if(norm(other.location).includes(norm(item.location))||norm(item.location).includes(norm(other.location)))n+=10;const a=norm(item.title+' '+item.description).split(/\\W+/).filter(Boolean),b=new Set(norm(other.title+' '+other.description).split(/\\W+/));n+=Math.min(10,a.filter(x=>x.length>3&&b.has(x)).length*2);return Math.min(100,n)};
 for(const candidate of candidates){const confidence=score(candidate);if(confidence>=45){await notify(candidate.owner,`Possible ${item.status} item match (${confidence}%): ${item.title}`,item._id);if(String(candidate.owner)!==String(item.owner))await notify(item.owner,`Possible match found (${confidence}%): ${candidate.title}`,candidate._id);}}
 if(item.isEmergency){const urgentUsers=await U.find({classrooms:classroom,_id:{$ne:req.user._id}}).select('_id');for(const u of urgentUsers)await notify(u,`🚨 EMERGENCY LOST ITEM: ${title} at ${location}`,item._id);}
 res.json(await item.populate('owner','name email'))}catch(e){res.status(500).json({error:'Could not create report.'})}});
app.patch('/api/items/:id',auth,async(req,res)=>{let item=await I.findById(req.params.id);if(!item)return res.status(404).json({error:'Report not found.'});if(String(item.owner)!==String(req.user._id)&&req.user.role!=='admin')return res.status(403).json({error:'Only the owner or admin can update this report.'});if(['lost','found','returned'].includes(req.body.status))item.status=req.body.status;await item.save();res.json(item)});
app.post('/api/items/:id/save',auth,async(req,res)=>{const id=req.params.id;if(req.user.saved.includes(id))req.user.saved=req.user.saved.filter(x=>x!==id);else req.user.saved.push(id);await req.user.save();res.json(req.user.saved)});
app.get('/api/notifications',auth,async(req,res)=>res.json(await N.find({user:req.user._id}).populate('item').sort({createdAt:-1}).limit(100)));
app.patch('/api/notifications/read',auth,async(req,res)=>{await N.updateMany({user:req.user._id},{read:true});res.json({ok:true})});

// A conversation is the unique pair of the report owner and the first finder.
// Every read/write checks that the authenticated user is one of those two people.
async function getConversation(itemId,userId,claim=false){
 let item=await I.findById(itemId).populate('owner','name email').populate('claimedBy','name email');
 if(!item) return {error:'Report not found.',status:404};
 const ownerId=String(item.owner._id), me=String(userId);
 if(ownerId===me) return {item,other:item.claimedBy,participant:true};
 if(item.claimedBy && String(item.claimedBy._id)!==me) return {error:'This report already has a private conversation with another student.',status:403};
 if(!item.claimedBy && claim){
   await I.updateOne({_id:item._id,claimedBy:{$exists:false}},{$set:{claimedBy:userId}});
   item=await I.findById(itemId).populate('owner','name email').populate('claimedBy','name email');
   if(!item.claimedBy || String(item.claimedBy._id)!==me) return {error:'Another student has already started this conversation.',status:409};
 }
 return {item,other:item.owner,participant:!!item.claimedBy && String(item.claimedBy._id)===me};
}
app.get('/api/messages/inbox',auth,async(req,res)=>{
 try{
   const items=await I.find({$or:[{owner:req.user._id},{claimedBy:req.user._id}],claimedBy:{$exists:true}}).populate('owner','name').populate('claimedBy','name').sort({updatedAt:-1});
   const rows=[];
   for(const item of items){
     const msgs=await M.find({item:item._id,$or:[{sender:req.user._id},{recipient:req.user._id}]}).sort({createdAt:-1}).limit(1);
     if(!msgs.length) continue;
     const unread=await M.countDocuments({item:item._id,recipient:req.user._id,read:false});
     rows.push({item,latest:msgs[0],unread,other:item.owner._id.equals(req.user._id)?item.claimedBy:item.owner});
   }
   rows.sort((a,b)=>new Date(b.latest.createdAt)-new Date(a.latest.createdAt));res.json(rows);
 }catch(e){res.status(500).json({error:'Could not load inbox.'})}
});
app.get('/api/messages/:itemId',auth,async(req,res)=>{
 try{
   const c=await getConversation(req.params.itemId,req.user._id,true);if(c.error)return res.status(c.status).json({error:c.error});
   if(!c.participant)return res.json([]);
   const msgs=await M.find({item:c.item._id,$or:[{sender:req.user._id},{recipient:req.user._id}]}).populate('sender','name').populate('recipient','name').sort({createdAt:1});
   await M.updateMany({item:c.item._id,recipient:req.user._id,read:false},{$set:{read:true}});
   const otherId=String(c.other?._id||'');if(otherId)io.to(otherId).emit('messages:read',{itemId:String(c.item._id),reader:String(req.user._id)});
   res.json(msgs);
 }catch(e){res.status(500).json({error:'Could not load conversation.'})}
});
app.post('/api/messages/:itemId',auth,async(req,res)=>{
 try{
   const text=String(req.body.text||'').trim(), imageUrl=String(req.body.imageUrl||'');
   if(!text&&!imageUrl)return res.status(400).json({error:'Write a message or attach an image.'});
   if(text.length>4000)return res.status(413).json({error:'Message is too long.'});
   if(imageUrl && (!imageUrl.startsWith('data:image/') || imageUrl.length>2_500_000))return res.status(400).json({error:'Please attach a valid image smaller than 2 MB.'});
   const c=await getConversation(req.params.itemId,req.user._id,true);if(c.error)return res.status(c.status).json({error:c.error});
   if(!c.other || String(c.other._id)===String(req.user._id))return res.status(400).json({error:'A second student must start the conversation.'});
   const m=await M.create({sender:req.user._id,recipient:c.other._id,item:c.item._id,text,imageUrl,delivered:true});
   await I.updateOne({_id:c.item._id},{$set:{updatedAt:new Date()}});
   await notify(c.other._id,`New message about ${c.item.title}`,c.item._id);
   io.to(String(c.other._id)).emit('message',m);
   res.json(await m.populate('sender','name'));
 }catch(e){res.status(500).json({error:'Could not send message.'})}
});

// Claim workflow: private proof is checked server-side and never returned in public item listings.
const Claim=new mongoose.Schema({item:{type:mongoose.Schema.Types.ObjectId,ref:'Item',required:true},claimant:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},message:{type:String,default:''},status:{type:String,enum:['pending','approved','rejected'],default:'pending'}},{timestamps:true});
const C=mongoose.models.Claim||mongoose.model('Claim',Claim);
app.post('/api/items/:id/claims',auth,async(req,res)=>{try{const item=await I.findById(req.params.id).select('+identificationMarks');if(!item)return res.status(404).json({error:'Item not found'});if(String(item.owner)===String(req.user._id))return res.status(400).json({error:'You cannot claim your own report.'});if(item.status==='returned')return res.status(400).json({error:'This item is already returned.'});if(item.identificationMarks&&String(req.body.proof||'').trim().toLowerCase()!==item.identificationMarks.trim().toLowerCase())return res.status(400).json({error:'The identifying details did not match. Contact the owner for verification.'});const claim=await C.create({item:item._id,claimant:req.user._id,message:String(req.body.message||'').slice(0,500)});await notify(item.owner,`New ownership claim for ${item.title}`,item._id);res.status(201).json(claim)}catch(e){res.status(500).json({error:'Could not submit claim.'})}});
app.get('/api/items/:id/claims',auth,async(req,res)=>{const item=await I.findById(req.params.id);if(!item)return res.status(404).json({error:'Item not found'});if(String(item.owner)!==String(req.user._id)&&req.user.role!=='admin')return res.status(403).json({error:'Owner only'});res.json(await C.find({item:item._id}).populate('claimant','name email').sort({createdAt:-1}))});
app.patch('/api/claims/:id',auth,async(req,res)=>{const claim=await C.findById(req.params.id).populate('item');if(!claim)return res.status(404).json({error:'Claim not found'});if(String(claim.item.owner)!==String(req.user._id)&&req.user.role!=='admin')return res.status(403).json({error:'Owner only'});if(!['approved','rejected'].includes(req.body.status))return res.status(400).json({error:'Invalid decision'});claim.status=req.body.status;await claim.save();if(claim.status==='approved'){claim.item.claimedBy=claim.claimant;claim.item.status='returned';await claim.item.save();await U.updateOne({_id:claim.claimant},{$inc:{points:10}});await U.updateOne({_id:claim.item.owner},{$inc:{points:5}});await notify(claim.claimant,'Your ownership claim was approved.',claim.item._id)}else await notify(claim.claimant,'Your ownership claim was not approved.',claim.item._id);res.json(claim)});
app.get('/api/leaderboard',auth,async(req,res)=>res.json(await U.find({role:'student'}).select('name points badges').sort({points:-1}).limit(20)));
app.get('/api/me/activity',auth,async(req,res)=>{const [owned,saved,claims]=await Promise.all([I.find({owner:req.user._id}).sort({createdAt:-1}).limit(20),I.find({_id:{$in:req.user.saved}}).sort({createdAt:-1}),C.find({claimant:req.user._id}).populate('item','title status')]);res.json({owned,saved,claims})});
app.get('/api/admin/analytics',auth,async(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'Admin only'});const [total,lost,found,returned,users,monthly,categories]=await Promise.all([I.countDocuments(),I.countDocuments({status:'lost'}),I.countDocuments({status:'found'}),I.countDocuments({status:'returned'}),U.countDocuments(),I.aggregate([{$group:{_id:{$dateToString:{format:'%Y-%m',date:'$createdAt'}},count:{$sum:1}}},{$sort:{_id:1}},{$limit:12}]),I.aggregate([{$group:{_id:'$category',count:{$sum:1}}},{$sort:{count:-1}}])]);res.json({total,lost,found,returned,users,recoveryRate:total?Math.round(returned/total*100):0,monthly,categories})});
app.post('/api/items/:id/emergency',auth,async(req,res)=>{const item=await I.findById(req.params.id);if(!item)return res.status(404).json({error:'Item not found'});if(String(item.owner)!==String(req.user._id)&&req.user.role!=='admin')return res.status(403).json({error:'Owner or admin only'});item.isEmergency=!!req.body.active;item.emergencyReason=String(req.body.reason||item.emergencyReason||'').slice(0,300);item.emergencyExpiresAt=item.isEmergency?new Date(Date.now()+24*60*60*1000):null;await item.save();if(item.isEmergency){const recipients=await U.find({classrooms:item.classroom,_id:{$ne:req.user._id}}).select('_id');for(const u of recipients)await notify(u,`🚨 URGENT: ${item.title} — ${item.location}`,item._id)}res.json(item)});
app.get('/api/admin/emergencies',auth,async(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'Admin only'});res.json(await I.find({isEmergency:true,emergencyExpiresAt:{$gt:new Date()}}).populate('owner','name email').sort({createdAt:-1}))});

app.get('/api/admin/items',auth,async(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'Admin only'});res.json(await I.find().populate('owner','name email').sort({createdAt:-1}))});
app.delete('/api/admin/items/:id',auth,async(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'Admin only'});await I.findByIdAndDelete(req.params.id);res.json({ok:true})});
app.get('/api/admin/users',auth,async(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'Admin only'});res.json(await U.find().select('-password').sort({createdAt:-1}))});

const onlineUsers=new Map();
io.use(async(socket,next)=>{
 try{
   const token=socket.handshake.auth?.token;
   if(!token)return next(new Error('Authentication required'));
   const payload=jwt.verify(token,process.env.JWT_SECRET||'replace-this-secret');
   const user=await U.findById(payload.id).select('_id name');
   if(!user)return next(new Error('Invalid user'));
   socket.user=user;next();
 }catch(e){next(new Error('Unauthorized'))}
});
io.on('connection',socket=>{
 const uid=String(socket.user._id);socket.join(uid);
 onlineUsers.set(uid,(onlineUsers.get(uid)||0)+1);
 io.emit('presence:update',{userId:uid,online:true});
 socket.on('typing:start',async({itemId}={})=>{
   const c=await getConversation(itemId,uid,false);
   if(c.participant&&c.other)io.to(String(c.other._id)).emit('typing:update',{itemId, userId:uid,typing:true});
 });
 socket.on('typing:stop',async({itemId}={})=>{
   const c=await getConversation(itemId,uid,false);
   if(c.participant&&c.other)io.to(String(c.other._id)).emit('typing:update',{itemId,userId:uid,typing:false});
 });
 socket.on('disconnect',()=>{
   const count=Math.max(0,(onlineUsers.get(uid)||1)-1);
   if(count)onlineUsers.set(uid,count);else{onlineUsers.delete(uid);io.emit('presence:update',{userId:uid,online:false,lastSeen:new Date()})}
 });
});
app.get('/api/users/:id/presence',auth,(req,res)=>res.json({online:(onlineUsers.get(String(req.params.id))||0)>0}));

const port=process.env.PORT||3001;mongoose.connect(process.env.MONGODB_URI||'mongodb://127.0.0.1:27017/classfind').then(()=>server.listen(port,()=>console.log(`ClassFind API running on ${port}; MongoDB connected`))).catch(e=>{console.error('MongoDB connection failed:',e.message);process.exit(1)});
