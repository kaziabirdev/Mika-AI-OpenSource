import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

export default function EditRequestModal({
  editingMessage,
  setEditingMessage,
  submitEdit
}) {
  return (
    <AnimatePresence>
      {editingMessage && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.95 }} 
            className="bg-white dark:bg-[#1a1f27] border border-transparent dark:border-[#2a3038] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="p-4 border-b border-gray-100 dark:border-[#2a3038] flex justify-between items-center bg-gray-50 dark:bg-[#14181f]"> 
              <h3 className="text-sm font-semibold text-gray-800 dark:text-[#e6edf3]">Edit Request</h3> 
              <button 
                type="button"
                onClick={() => setEditingMessage(null)} 
                className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-lg cursor-pointer transition-colors"
                title="Close"
              >
                <X size={16} />
              </button> 
            </div>
            <div className="p-4"> 
              <textarea 
                value={editingMessage.text} 
                onChange={(e) => setEditingMessage({ ...editingMessage, text: e.target.value })} 
                className="w-full h-32 p-3 bg-gray-50 dark:bg-[#232a33] border border-gray-200 dark:border-[#2e3640] rounded-xl outline-none focus:border-emerald-500 text-sm text-gray-900 dark:text-[#e6edf3] resize-none" 
              /> 
            </div>
            <div className="p-4 pt-0 flex justify-end gap-2"> 
              <button 
                type="button"
                onClick={() => setEditingMessage(null)} 
                className="px-4 py-2 text-xs font-medium text-gray-700 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-gray-100 bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button> 
              <button 
                type="button"
                onClick={submitEdit} 
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-700 dark:hover:bg-emerald-400 text-white dark:text-[#0f1419] rounded-xl transition-colors cursor-pointer shadow-xs"
              >
                Save &amp; Submit
              </button> 
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
