// A viewport-sized layer with a clear window. It never intercepts input.
const shade=document.createElement('div')
shade.className='guide-shade'
shade.setAttribute('aria-hidden','true')
const aperture=document.createElement('div')
aperture.className='guide-aperture'
shade.append(aperture)
document.body.append(shade)

const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
let litControl:HTMLElement|null=null
let slide:Animation|undefined
let placementFrame=0
const observedLayout=new ResizeObserver(queuePlacement)

function queuePlacement(){
  if(!placementFrame)placementFrame=requestAnimationFrame(()=>{
    placementFrame=0
    if(litControl?.isConnected)placeAperture(litControl)
  })
}
function placeAperture(target:HTMLElement){
  const rect=target.getBoundingClientRect()
  const layer=shade.getBoundingClientRect()
  const pad=5
  const geometry={
    transform:'translate('+Math.round(rect.left-layer.left-pad)+'px, '+Math.round(rect.top-layer.top-pad)+'px)',
    width:Math.round(rect.width+2*pad)+'px',height:Math.round(rect.height+2*pad)+'px'
  }
  // A scroll or reflow must keep the opening attached to its control.
  if(aperture.style.transform!==geometry.transform||aperture.style.width!==geometry.width||aperture.style.height!==geometry.height){
    slide?.cancel()
    Object.assign(aperture.style,geometry)
  }
  return geometry
}
function spotlight(target:HTMLElement|null){
  const visible=!!litControl && shade.classList.contains('is-lit')
  const old=getComputedStyle(aperture)
  const from={transform:old.transform,width:old.width,height:old.height}
  const host=target?.closest('dialog')??document.body
  const sameLayer=shade.parentElement===host
  observedLayout.disconnect()
  slide?.cancel()
  litControl=target
  if(!target){
    shade.classList.remove('is-lit')
    return
  }
  if(!sameLayer)host.append(shade)
  const to=placeAperture(target)
  shade.classList.add('is-lit')
  if(visible&&sameLayer&&!reducedMotion.matches){
    slide=aperture.animate([from,to],{duration:280,easing:'cubic-bezier(.22,.75,.22,1)'})
  }
  observedLayout.observe(target)
  observedLayout.observe(host===document.body?byId('instructions'):host)
}
window.addEventListener('scroll',queuePlacement,{capture:true,passive:true})
window.addEventListener('resize',queuePlacement)
window.visualViewport?.addEventListener('resize',queuePlacement)
window.visualViewport?.addEventListener('scroll',queuePlacement)
reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)slide?.cancel()})
