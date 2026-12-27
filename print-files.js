/* File selection stays separate from an explicit, single-printer start. */
(function(root){'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const requestId=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  class PrintFileBrowser{
    constructor({api,onChange,onError,demo}){
      Object.assign(this,{api,onChange,onError,demo});this.epoch=0;this.busy=false;
      this.dialog=document.getElementById('filesDialog');
      this.dialog.addEventListener('close',()=>{this.epoch++;this.selection=null;this.pendingRequestId=null;});
      this.dialog.addEventListener('click',event=>this.click(event));
      this.dialog.addEventListener('submit',event=>this.start(event));
      this.dialog.addEventListener('input',event=>{if(event.target.id==='fileSearch')this.renderRows(event.target.value);});
      this.dialog.addEventListener('change',event=>{if(event.target.id==='uploadPrintFile')this.upload(event.target);});
    }
    async open(printer){
      if(this.busy)return;
      this.printer={...printer};this.selection=null;this.pendingRequestId=null;const epoch=++this.epoch;
      this.dialog.innerHTML=`<div class="dialog-top"><div><div class="eyebrow">FILES & PRINT</div><h2>${escape(printer.name)}</h2></div><button class="icon-button" data-files-close aria-label="Close printer files">×</button></div><div id="filePanel"><p role="status">Loading files from this printer…</p></div>`;
      if(!this.dialog.open)this.dialog.showModal();
      try{const listing=await this.api('files/'+printer.ci_id);if(epoch!==this.epoch)return;this.listing=listing;this.renderLibrary();}
      catch(error){if(epoch===this.epoch)this.message(error.message);}
    }
    observe(fleet){
      if(!this.dialog.open||!this.pendingRequestId)return;
      const command=fleet.find(p=>p.ci_id===this.printer?.ci_id)?.last_command;
      const output=document.getElementById('startFileOutcome');
      if(output&&command?.request_id===this.pendingRequestId){
        output.textContent=`${command.outcome}: ${command.message}`;
        if(command.outcome==='confirmed')document.getElementById('startFileButton').textContent='Print observed';
      }
    }
    message(message){document.getElementById('filePanel').innerHTML=`<p class="file-notice" role="status">${escape(message)}</p><button class="button secondary" data-files-refresh>Reload files</button>`;}
    renderLibrary(){
      const p=this.printer,data=this.listing;
      document.getElementById('filePanel').innerHTML=`<p class="muted">Files already on ${escape(p.name)}. Uploading a file never starts a print. Slice models for this exact printer first.</p><div class="file-toolbar"><input id="fileSearch" type="search" aria-label="Search printer files" placeholder="Find a file…"><button class="button small secondary" data-files-refresh>Refresh</button>${data.can_upload?`<label class="button small secondary file-upload">Upload sliced file<input id="uploadPrintFile" type="file" accept="${escape(data.extensions)}"></label>`:''}</div><p id="fileStatus" class="muted" role="status">${escape(data.reason)}${!data.can_start?(data.controls_enabled?' The printer must be ready or finished before starting another job.':' Starting is disabled until file printing are enabled in printer details.'):''}</p><div id="printerFileRows" class="printer-file-rows"></div>`;
      this.renderRows('');
    }
    renderRows(search){
      const rows=this.listing.files.filter(f=>f.path.toLowerCase().includes(search.toLowerCase()));
      document.getElementById('printerFileRows').innerHTML=rows.map(f=>`<div class="printer-file-row"><div><strong>${escape(f.path)}</strong><small>${(f.size/1048576).toFixed(2)} MiB${f.modified?' · '+new Date(f.modified*1000).toLocaleString():''}</small></div><button class="button small secondary" data-file-path="${escape(f.path)}">Review file</button></div>`).join('')||'<p>No matching sliced files on this printer.</p>';
    }
    async click(event){
      const button=event.target.closest('button');if(!button)return;
      if(button.hasAttribute('data-files-close')){if(!this.busy)this.dialog.close();return;}
      if(this.busy)return;
      if(button.hasAttribute('data-files-refresh')||button.hasAttribute('data-files-back')){await this.open(this.printer);return;}
      if(button.dataset.filePath){
        this.busy=true;button.disabled=true;button.textContent='Inspecting…';const epoch=this.epoch;
        try{const selected=await this.api('files/'+this.printer.ci_id+'/prepare',{path:button.dataset.filePath});if(epoch!==this.epoch)return;this.selection=selected;this.renderReview();}
        catch(error){if(epoch===this.epoch){this.onError(error.message);button.disabled=false;button.textContent='Review file';}}
        finally{this.busy=false;}
      }
    }
    renderReview(){
      const s=this.selection,p=this.printer;
      document.getElementById('filePanel').innerHTML=`<form id="startFileForm"><div class="file-selection"><small>PRINTER</small><strong>${escape(p.name)}</strong><small>SLICED FILE</small><strong>${escape(s.path)}</strong>${s.model?`<small>SLICED PRINTER MODEL</small><strong>${escape(s.model)}</strong>`:''}</div><p class="muted">${escape(s.note||'Review the selected sliced file before starting.')} This selection expires in three minutes.</p>${s.bambu?`<label>Plate<select name="plate" required><option value="">Choose a plate</option>${s.plates.map(n=>`<option value="${n}">Plate ${n}${s.plate_filaments?.[String(n)]>1?' · multiple materials; use Bambu Studio':''}</option>`).join('')}</select></label><label class="file-check"><input name="external_spool" type="checkbox" required>Use the loaded external spool (AMS is not supported here).</label><label class="file-check"><input name="bed_leveling" type="checkbox" checked>Level the bed before printing.</label>`:''}<label class="file-check"><input name="profile_checked" type="checkbox" required>I checked that this sliced file matches this printer, nozzle, material and build plate.</label><label class="file-check"><input name="bed_clear" type="checkbox" required>I checked this printer’s bed is clear and ready.</label><div id="startFileOutcome" role="status"></div><div class="dialog-actions"><button type="button" class="button secondary" data-files-back>Back to files</button><button class="button primary" id="startFileButton" ${this.listing.can_start?'':'disabled'}>Start this print</button></div>${!this.listing.can_start?(this.listing.controls_enabled?'<p class="file-notice">The printer must be ready or finished before another print can start.</p>':'<p class="file-notice">Enable file printing in printer details before starting.</p>'):''}</form>`;
    }
    async start(event){
      event.preventDefault();if(this.busy||!this.selection||!this.listing.can_start)return;
      const form=event.target;if(form.id!=='startFileForm'||!form.reportValidity())return;
      this.busy=true;const epoch=this.epoch;const button=document.getElementById('startFileButton');button.disabled=true;button.textContent='Sending once…';
      const values=new FormData(form),selection=this.selection;
      const options=selection.bambu?{plate:Number(values.get('plate')),external_spool:values.has('external_spool'),bed_leveling:values.has('bed_leveling')}:{};
      const request={ticket:selection.ticket,request_id:requestId(),bed_clear:values.has('bed_clear'),profile_checked:values.has('profile_checked'),options};
      this.pendingRequestId=request.request_id;
      try{
        const response=await this.api('files/'+this.printer.ci_id+'/start',request);
        if(epoch!==this.epoch)return;
        const command=response.command;
        document.getElementById('startFileOutcome').textContent=`${command.outcome}: ${command.message}`;
        button.textContent='Request recorded';this.selection=null;await this.onChange();
      }catch(error){
        // Do not create a fresh request ID after an interrupted response: the
        // machine may already have started. Operator must inspect it first.
        if(epoch===this.epoch){document.getElementById('startFileOutcome').textContent=error.message+' If delivery was interrupted, inspect the printer before making another request.';button.textContent='Review printer before retrying';this.selection=null;}
      }finally{this.busy=false;}
    }
    async upload(input){
      const file=input.files?.[0];if(!file||this.busy)return;
      if(file.size>64*1048576||file.size===0){this.onError('Choose a sliced file up to 64 MiB.');input.value='';return;}
      this.busy=true;const status=document.getElementById('fileStatus');status.textContent='Uploading file only. No print will start…';const epoch=this.epoch;
      try{
        const url=new URL('/api/files/'+this.printer.ci_id+'/upload',location.origin);url.searchParams.set('name',file.name);if(this.demo)url.searchParams.set('demo','1');
        const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
        const result=await response.json();if(!response.ok)throw Error(result.error?.message||'Upload failed');
        if(epoch===this.epoch){this.busy=false;await this.open(this.printer);document.getElementById('fileStatus').textContent='Uploaded '+result.path+'. Nothing has been started.';}
      }catch(error){if(epoch===this.epoch)status.textContent=error.message+' Refresh files before uploading again.';}
      finally{this.busy=false;}
    }
  }
  root.PrintFileBrowser=PrintFileBrowser;
})(window);
