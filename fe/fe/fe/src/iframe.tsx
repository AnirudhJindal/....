import React from 'react'

export const Iiframe = () => {
  return (
<div className="bg-gray-100 border-t p-4">
  <div className="max-w-4xl mx-auto">
    <h2 className="text-sm font-semibold mb-2 text-gray-600">
      Remote Browser (VNC)
    </h2>
    <div className="w-full h-[500px] border rounded-lg overflow-hidden shadow">
      <iframe
        src="http://localhost:6080/vnc/vnc.html?host=192.168.1.3&port=5900"
        title="VNC Viewer"
        className="w-full h-full"
        frameBorder="0"
      />
    </div>
  </div>
</div>
  )
}
