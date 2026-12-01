import {useEffect} from 'react'
import {useMap} from 'react-leaflet'

export default function LandMapViewport() {
  const map=useMap()
  useEffect(()=>{
    const container=map.getContainer()
    const observer=new ResizeObserver(()=>{ if(container.isConnected && container.clientWidth>0 && container.clientHeight>0) map.invalidateSize({animate:false}) })
    observer.observe(container)
    // Leaflet restores window scroll when focusing, but this app has nested
    // scrollers. Keep the target in place between pointer down and pointer up.
    const focus=(event: MouseEvent)=>{
      if(!(event.target instanceof Element) || event.target.closest('.leaflet-control,.leaflet-popup,input,select,button,a')) return
      container.focus({preventScroll:true})
      if(event.target.closest('.leaflet-marker-icon')) event.preventDefault()
    }
    container.addEventListener('mousedown',focus,true)
    return ()=>{observer.disconnect();container.removeEventListener('mousedown',focus,true)}
  },[map])
  return null
}
