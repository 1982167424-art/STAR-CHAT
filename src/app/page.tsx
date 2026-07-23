'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

const API_ENDPOINT = '/api/chat';
const MODEL = 'Gpt-Oss-20B';

const STORAGE_KEY = 'star-chat-data';

const defaultQuickActions = [
  { text: '给我推荐几本科幻小说', icon: '📚' },
  { text: '用程序员的语气安慰一只失恋的猫', icon: '🐱' },
  { text: '解释量子计算的基本原理', icon: '🔬' },
  { text: '帮我写一封英文求职信', icon: '✉️' },
];

export default function Home() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const currentChat = chats.find(c => c.id === currentChatId);
  const messages = currentChat?.messages || [];

  // Load data from localStorage
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const data = JSON.parse(saved);
        setChats(data.chats || []);
        setCurrentChatId(data.currentChatId || null);
      } catch (e) {
        console.error('Failed to load data:', e);
      }
    }
  }, []);

  // Save data to localStorage
  useEffect(() => {
    if (chats.length > 0 || currentChatId) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ chats, currentChatId }));
    }
  }, [chats, currentChatId]);

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Auto resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 150) + 'px';
    }
  }, [inputValue]);

  const createNewChat = useCallback(() => {
    const newChat: Chat = {
      id: Date.now().toString(),
      title: '新对话',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setChats(prev => [newChat, ...prev]);
    setCurrentChatId(newChat.id);
  }, []);

  const deleteChat = useCallback((chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setChats(prev => prev.filter(c => c.id !== chatId));
    if (currentChatId === chatId) {
      setCurrentChatId(null);
    }
  }, [currentChatId]);

  const updateChatTitle = useCallback((chatId: string, title: string) => {
    setChats(prev => prev.map(c => 
      c.id === chatId ? { ...c, title } : c
    ));
  }, []);

  const sendMessage = useCallback(async (content: string) => {
    if (!content.trim() || isLoading) return;

    let targetChatId = currentChatId;
    
    // Create new chat if none selected
    if (!targetChatId) {
      const newChat: Chat = {
        id: Date.now().toString(),
        title: content.slice(0, 20) + (content.length > 20 ? '...' : ''),
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setChats(prev => [newChat, ...prev]);
      targetChatId = newChat.id;
      setCurrentChatId(targetChatId);
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: content.trim(),
      timestamp: Date.now(),
    };

    // Update chat title with first message
    setChats(prev => {
      const chat = prev.find(c => c.id === targetChatId);
      if (chat && chat.messages.length === 0) {
        return prev.map(c => 
          c.id === targetChatId 
            ? { ...c, title: content.slice(0, 20) + (content.length > 20 ? '...' : '') }
            : c
        );
      }
      return prev;
    });

    // Add user message
    setChats(prev => prev.map(c => 
      c.id === targetChatId 
        ? { ...c, messages: [...c.messages, userMessage], updatedAt: Date.now() }
        : c
    ));

    setInputValue('');
    setIsLoading(true);

    try {
      const response = await fetch(API_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [
            ...messages.map(m => ({ role: m.role, content: m.content })),
            { role: 'user', content: content.trim() }
          ],
        }),
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
      };

      // Add empty assistant message
      setChats(prev => prev.map(c => 
        c.id === targetChatId 
          ? { ...c, messages: [...c.messages, assistantMessage] }
          : c
      ));

      // Stream response
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullContent = '';

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const data = line.slice(6);
              if (data === '[DONE]') continue;

              try {
                const json = JSON.parse(data);
                const content = json.choices?.[0]?.delta?.content;
                if (content) {
                  fullContent += content;
                  setChats(prev => prev.map(c => 
                    c.id === targetChatId 
                      ? {
                          ...c,
                          messages: c.messages.map(m => 
                            m.id === assistantMessage.id 
                              ? { ...m, content: fullContent }
                              : m
                          ),
                          updatedAt: Date.now(),
                        }
                      : c
                  ));
                }
              } catch (e) {
                // Skip invalid JSON
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('API Error:', error);
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: '抱歉，请求出错了。请检查网络连接后重试。',
        timestamp: Date.now(),
      };
      setChats(prev => prev.map(c => 
        c.id === targetChatId 
          ? { ...c, messages: [...c.messages, errorMessage] }
          : c
      ));
    } finally {
      setIsLoading(false);
    }
  }, [currentChatId, messages, isLoading]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(inputValue);
    }
  };

  const handleQuickAction = (text: string) => {
    sendMessage(text);
  };

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <div className={`sidebar sidebar-transition ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="p-4 border-b border-primary-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-primary-dark flex items-center justify-center">
                <span className="text-white font-bold text-lg">S</span>
              </div>
              <div>
                <h1 className="font-bold text-gray-800">STAR-CHAT</h1>
                <p className="text-xs text-gray-500">AI 智能助手</p>
              </div>
            </div>
          </div>

          {/* New Chat Button */}
          <div className="p-3">
            <button
              onClick={createNewChat}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary-50 text-primary hover:bg-primary-100 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span className="font-medium">新建对话</span>
            </button>
          </div>

          {/* Chat List */}
          <div className="flex-1 overflow-y-auto px-3 pb-3">
            <div className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2 px-1">
              历史对话
            </div>
            {chats.map(chat => (
              <div
                key={chat.id}
                onClick={() => setCurrentChatId(chat.id)}
                className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors mb-1 ${
                  currentChatId === chat.id
                    ? 'bg-primary-100 text-primary'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
                <span className="flex-1 truncate text-sm">{chat.title}</span>
                <button
                  onClick={(e) => deleteChat(chat.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:bg-gray-200 rounded transition-opacity"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            ))}
          </div>

          {/* Bottom Info */}
          <div className="p-4 border-t border-primary-100">
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <div className="w-2 h-2 rounded-full bg-green-400"></div>
              <span>数据已同步到本地</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-primary-100 bg-white/80 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 hover:bg-primary-50 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div>
              <h2 className="font-semibold text-gray-800">
                {currentChat?.title || 'STAR-CHAT'}
              </h2>
              <p className="text-xs text-gray-500">Gpt-Oss-20B</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 text-xs font-medium text-primary bg-primary-50 rounded-full">
              {MODEL}
            </span>
          </div>
        </div>

        {/* Messages */}
        <div className="messages-area">
          {messages.length === 0 ? (
            <div className="welcome-screen">
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-primary to-primary-dark flex items-center justify-center mb-6 shadow-lg">
                <span className="text-white text-3xl font-bold">S</span>
              </div>
              <h1 className="text-3xl font-bold text-gray-800 mb-2">STAR-CHAT</h1>
              <p className="text-gray-500 mb-8">陪您聊天、创作或脑洞大开，准备好探索无限可能</p>
              
              <div className="text-sm text-gray-400 mb-4">您可以这样问</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-lg">
                {defaultQuickActions.map((action, index) => (
                  <button
                    key={index}
                    onClick={() => handleQuickAction(action.text)}
                    className="quick-action flex items-center gap-3"
                  >
                    <span className="text-xl">{action.icon}</span>
                    <span className="text-sm text-gray-600">{action.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`message-animate mb-4 flex ${
                    message.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {message.role === 'assistant' && (
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-primary-dark flex items-center justify-center mr-3 flex-shrink-0">
                      <span className="text-white text-sm font-bold">S</span>
                    </div>
                  )}
                  <div className={`message-bubble ${
                    message.role === 'user' ? 'user-message' : 'assistant-message'
                  }`}>
                    <div className="whitespace-pre-wrap">{message.content}</div>
                  </div>
                </div>
              ))}
              {isLoading && (
                <div className="message-animate flex justify-start mb-4">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-primary-dark flex items-center justify-center mr-3 flex-shrink-0">
                    <span className="text-white text-sm font-bold">S</span>
                  </div>
                  <div className="message-bubble assistant-message">
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                      <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                      <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input Area */}
        <div className="input-area">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-end gap-3 bg-white rounded-2xl border border-primary-200 p-2 shadow-sm">
              <textarea
                ref={textareaRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="有问题，尽管问。Shift + Enter 换行"
                className="flex-1 resize-none border-0 bg-transparent px-3 py-2 text-gray-700 placeholder-gray-400 focus:ring-0"
                rows={1}
                disabled={isLoading}
              />
              <button
                onClick={() => sendMessage(inputValue)}
                disabled={!inputValue.trim() || isLoading}
                className={`p-3 rounded-xl transition-all ${
                  inputValue.trim() && !isLoading
                    ? 'btn-primary text-white'
                    : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                }`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </div>
            <div className="text-center mt-2 text-xs text-gray-400">
              由 AI 生成内容仅供参考
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
